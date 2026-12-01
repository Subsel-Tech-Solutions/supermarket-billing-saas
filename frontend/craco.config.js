module.exports = {
  webpack: {
    configure: (webpackConfig) => {
      const sourceMapLoaderRule = webpackConfig.module.rules.find(
        (rule) =>
          rule.enforce === "pre" &&
          typeof rule.loader === "string" &&
          rule.loader.includes("source-map-loader"),
      );

      if (sourceMapLoaderRule) {
        sourceMapLoaderRule.exclude = [].concat(
          sourceMapLoaderRule.exclude || [],
          /[\\/]node_modules[\\/]html5-qrcode[\\/]/,
        );
      }

      return webpackConfig;
    },
  },
  devServer: (devServerConfig) => {
    // CRA sets allowedHosts to [undefined] when HOST is 127.0.0.1 alongside package.json proxy.
    if (Array.isArray(devServerConfig.allowedHosts)) {
      const validHosts = devServerConfig.allowedHosts.filter(
        (host) => typeof host === "string" && host.length > 0,
      );
      devServerConfig.allowedHosts =
        validHosts.length > 0 ? validHosts : ["localhost", "127.0.0.1"];
    }
    return devServerConfig;
  },
};
