// Android Firebase client configuration is supplied by the build environment.
module.exports = ({config}) => {
  const file = process.env.KRIBWISE_ANDROID_GOOGLE_SERVICES_FILE;
  return file ? {...config,android:{...config.android,googleServicesFile:file}} : config;
};
