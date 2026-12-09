package expo.modules.octopvoicecall

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder

/**
 * Keeps a live call's microphone when the app goes to the background or the screen locks, as
 * `UIBackgroundModes: audio` does on iOS. Without it Android silences the recorder as soon as the
 * app leaves the screen. Shows the ongoing-call notification; tapping it brings the app back.
 */
class CallService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val notice = Notice(
      title = intent?.getStringExtra(EXTRA_TITLE).orEmpty(),
      text = intent?.getStringExtra(EXTRA_TEXT).orEmpty(),
      channel = intent?.getStringExtra(EXTRA_CHANNEL).orEmpty(),
    )
    val since = intent?.getLongExtra(EXTRA_SINCE, 0L)?.takeIf { it > 0 } ?: System.currentTimeMillis()
    try {
      val notification = build(notice, since)
      if (Build.VERSION.SDK_INT >= 29) {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
      } else {
        startForeground(NOTIFICATION_ID, notification)
      }
    } catch (_: Exception) {
      // Not allowed right now: the call still works while the app is on screen.
      stopSelf()
    }
    return START_NOT_STICKY
  }

  /** Swiped away from Recents: end the call, as iOS does when the app is closed. */
  override fun onTaskRemoved(rootIntent: Intent?) {
    taskRemoved?.invoke()
    stopSelf()
  }

  private fun build(notice: Notice, since: Long): Notification {
    val builder = if (Build.VERSION.SDK_INT >= 26) {
      val manager = getSystemService(NotificationManager::class.java)
      val channel = NotificationChannel(CHANNEL_ID, notice.channel.ifEmpty { notice.title }, NotificationManager.IMPORTANCE_LOW).apply {
        setShowBadge(false)
        setSound(null, null)
        enableVibration(false)
      }
      manager.createNotificationChannel(channel)
      Notification.Builder(this, CHANNEL_ID)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    val open = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED
    }
    builder
      .setSmallIcon(R.drawable.octop_call_notice)
      .setContentTitle(notice.title)
      .setContentText(notice.text)
      .setCategory(Notification.CATEGORY_CALL)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(true)
      .setWhen(since)
      .setUsesChronometer(true)
    if (open != null) {
      builder.setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
    }
    if (Build.VERSION.SDK_INT >= 31) {
      builder.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
    }
    return builder.build()
  }

  /** The notification's text, in the app's own language (JS passes it). */
  data class Notice(val title: String, val text: String, val channel: String)

  companion object {
    private const val CHANNEL_ID = "octop_voice_call"
    private const val NOTIFICATION_ID = 7301
    private const val EXTRA_TITLE = "title"
    private const val EXTRA_TEXT = "text"
    private const val EXTRA_CHANNEL = "channel"
    private const val EXTRA_SINCE = "since"

    /** Set by the module while a call runs. */
    @Volatile var taskRemoved: (() -> Unit)? = null

    fun start(context: Context, notice: Notice) {
      val intent = Intent(context, CallService::class.java)
        .putExtra(EXTRA_TITLE, notice.title)
        .putExtra(EXTRA_TEXT, notice.text)
        .putExtra(EXTRA_CHANNEL, notice.channel)
        .putExtra(EXTRA_SINCE, System.currentTimeMillis())
      runCatching {
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
      }
    }

    fun stop(context: Context) {
      runCatching { context.stopService(Intent(context, CallService::class.java)) }
    }
  }
}
