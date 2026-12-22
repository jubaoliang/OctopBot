Pod::Spec.new do |s|
  s.name           = 'OctopVoiceCall'
  s.version        = '1.0.0'
  s.summary        = 'Two-way call audio for OctopBot voice calls'
  s.description    = 'Echo-cancelled 16 kHz microphone frames, streamed 24 kHz playback and call cue sounds.'
  s.license        = 'MIT'
  s.author         = 'OctopBot'
  s.homepage       = 'https://github.com/TencentCloud/Octop'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.resource_bundles = { 'OctopVoiceCallTones' => ['tones/*.wav'] }
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
