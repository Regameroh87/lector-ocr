Pod::Spec.new do |s|
  s.name           = 'Hojas'
  s.version        = '1.0.0'
  s.summary        = 'Hojas de Papelito'
  s.description    = 'PDF a imágenes, bordes, enderezado y filtros'
  s.author         = ''
  s.homepage       = 'https://example.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = "**/*.{h,m,swift}"
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
