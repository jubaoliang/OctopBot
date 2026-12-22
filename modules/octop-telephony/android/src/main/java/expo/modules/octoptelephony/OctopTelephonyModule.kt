package expo.modules.octoptelephony

import android.Manifest
import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Telephony
import android.telephony.SmsManager
import expo.modules.interfaces.permissions.Permissions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Direct SMS and calls for the device tools (`src/platform/telephony.ts`, Android only).
 * JS gates every call behind the consent switch and the approval card; the permission is
 * checked again here so a revoked grant fails cleanly instead of crashing.
 */
class OctopTelephonyModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val permissionsManager
    get() = appContext.permissions ?: throw Exceptions.PermissionsModuleNotFound()

  override fun definition() = ModuleDefinition {
    Name("OctopTelephony")

    AsyncFunction("getPermissionsAsync") { kind: String, promise: Promise ->
      Permissions.getPermissionsWithPermissionsManager(permissionsManager, promise, *permissionsFor(kind))
    }

    AsyncFunction("requestPermissionsAsync") { kind: String, promise: Promise ->
      Permissions.askForPermissionsWithPermissionsManager(permissionsManager, promise, *permissionsFor(kind))
    }

    AsyncFunction("readSms") { query: String?, limit: Int ->
      ensureGranted(Manifest.permission.READ_SMS)
      readSms(query?.trim()?.takeIf { it.isNotEmpty() }, limit.coerceIn(1, MAX_SMS_ROWS))
    }

    AsyncFunction("sendSms") { number: String, body: String, promise: Promise ->
      ensureGranted(Manifest.permission.SEND_SMS)
      val to = number.trim()
      if (to.isEmpty() || body.isEmpty()) {
        throw CodedException("ERR_SMS_INVALID", "A number and a message body are required", null)
      }
      sendSms(to, body, promise)
    }

    AsyncFunction("call") { number: String ->
      ensureGranted(Manifest.permission.CALL_PHONE)
      val to = number.trim()
      if (to.isEmpty()) {
        throw CodedException("ERR_CALL_INVALID", "A number is required", null)
      }
      val activity: Activity? = appContext.currentActivity
      val intent = Intent(Intent.ACTION_CALL, Uri.fromParts("tel", to, null))
      if (activity == null) {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      (activity ?: context).startActivity(intent)
      mapOf("status" to "placed")
    }
  }

  private fun permissionsFor(kind: String): Array<String> = when (kind) {
    "sms" -> arrayOf(Manifest.permission.READ_SMS, Manifest.permission.SEND_SMS)
    "call" -> arrayOf(Manifest.permission.CALL_PHONE)
    else -> throw CodedException("ERR_UNKNOWN_CAPABILITY", "Unknown telephony capability: $kind", null)
  }

  private fun ensureGranted(permission: String) {
    if (!permissionsManager.hasGrantedPermissions(permission)) {
      throw CodedException("ERR_PERMISSION_DENIED", "Missing permission $permission", null)
    }
  }

  /** Newest first, inbox and sent only; [query] matches the number or the body. */
  private fun readSms(query: String?, limit: Int): List<Map<String, Any>> {
    val selection = StringBuilder("${Telephony.Sms.TYPE} IN (?, ?)")
    val args = mutableListOf(
      Telephony.Sms.MESSAGE_TYPE_INBOX.toString(),
      Telephony.Sms.MESSAGE_TYPE_SENT.toString(),
    )
    if (query != null) {
      selection.append(" AND (${Telephony.Sms.ADDRESS} LIKE ? ESCAPE '\\' OR ${Telephony.Sms.BODY} LIKE ? ESCAPE '\\')")
      val pattern = "%" + query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
      args += pattern
      args += pattern
    }
    val projection = arrayOf(
      Telephony.Sms._ID,
      Telephony.Sms.ADDRESS,
      Telephony.Sms.BODY,
      Telephony.Sms.DATE,
      Telephony.Sms.TYPE,
    )
    val rows = mutableListOf<Map<String, Any>>()
    context.contentResolver.query(
      Telephony.Sms.CONTENT_URI,
      projection,
      selection.toString(),
      args.toTypedArray(),
      "${Telephony.Sms.DATE} DESC",
    )?.use { cursor ->
      while (rows.size < limit && cursor.moveToNext()) {
        val type = cursor.getInt(4)
        rows += mapOf(
          "id" to cursor.getLong(0).toString(),
          "address" to (cursor.getString(1) ?: ""),
          "body" to (cursor.getString(2) ?: ""),
          "date" to cursor.getLong(3).toDouble(),
          "type" to if (type == Telephony.Sms.MESSAGE_TYPE_SENT) "sent" else "inbox",
        )
      }
    }
    return rows
  }

  /** Resolves once the radio has accepted every part, rejects on the first failed part. */
  private fun sendSms(number: String, body: String, promise: Promise) {
    val ctx = context
    val manager: SmsManager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      ctx.getSystemService(SmsManager::class.java)
    } else {
      @Suppress("DEPRECATION")
      SmsManager.getDefault()
    }
    val parts = manager.divideMessage(body)
    val action = "${ctx.packageName}.OCTOP_SMS_SENT.${UUID.randomUUID()}"
    val settled = AtomicBoolean(false)
    var pending = parts.size
    val handler = Handler(Looper.getMainLooper())

    lateinit var receiver: BroadcastReceiver
    lateinit var timeout: Runnable
    fun settle(error: CodedException?) {
      if (!settled.compareAndSet(false, true)) return
      handler.removeCallbacks(timeout)
      runCatching { ctx.unregisterReceiver(receiver) }
      if (error == null) promise.resolve(mapOf("status" to "sent")) else promise.reject(error)
    }
    receiver = object : BroadcastReceiver() {
      override fun onReceive(c: Context, intent: Intent) {
        if (resultCode != Activity.RESULT_OK) {
          settle(CodedException("ERR_SMS_SEND_FAILED", "The SMS was not sent (result $resultCode)", null))
          return
        }
        pending -= 1
        if (pending <= 0) settle(null)
      }
    }
    timeout = Runnable {
      settle(CodedException("ERR_SMS_TIMEOUT", "The SMS send was not confirmed", null))
    }

    val filter = IntentFilter(action)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      ctx.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      ctx.registerReceiver(receiver, filter, null, handler)
    }
    val sent = ArrayList<PendingIntent>(parts.size)
    parts.indices.forEach { index ->
      val intent = Intent(action).setPackage(ctx.packageName)
      sent += PendingIntent.getBroadcast(
        ctx,
        index,
        intent,
        PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_IMMUTABLE,
      )
    }
    handler.postDelayed(timeout, SEND_TIMEOUT_MS)
    try {
      if (parts.size == 1) {
        manager.sendTextMessage(number, null, body, sent[0], null)
      } else {
        manager.sendMultipartTextMessage(number, null, parts, sent, null)
      }
    } catch (error: Exception) {
      settle(CodedException("ERR_SMS_SEND_FAILED", error.message ?: "The SMS was not sent", error))
    }
  }

  private companion object {
    const val MAX_SMS_ROWS = 200
    const val SEND_TIMEOUT_MS = 60_000L
  }
}
