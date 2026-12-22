module.exports = {
  presets: [
    [
      "@babel/preset-env",
      process.env.NODE_ENV == "test" ? { targets: { node: process.version } } :
        process.env.NODE_ENV == "development" ? { targets: "last 2 Chrome versions, last 2 Firefox versions, last 2 Safari versions, last 2 Edge versions" } : {
          targets: "> 2%, ie 11, edge 14, samsung > 9, OperaMini all, UCAndroid > 12, Safari >= 9",
          useBuiltIns: "usage",
          corejs: 3,
        },
    ],
  ],
  plugins: [
    // Standard decorators, which lit 3 supports; decorated fields need `accessor`
    ["@babel/plugin-proposal-decorators", { version: "2023-11" }],
  ],
};
