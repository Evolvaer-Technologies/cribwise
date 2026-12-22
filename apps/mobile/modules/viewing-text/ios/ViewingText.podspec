Pod::Spec.new do |s|
  s.name = 'ViewingText'
  s.version = '1.0.0'
  s.summary = 'Kribwise on-device text recognition'
  s.author = 'Kribwise'
  s.license = 'Proprietary'
  s.homepage = 'https://kribwise.app'
  s.source = { :path => '.' }
  s.platform = :ios, '16.4'
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision'
  s.source_files = '**/*.swift'
end
