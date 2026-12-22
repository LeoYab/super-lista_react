// src/setupProxy.js
// Dev-server proxy to the supermarkets' catalog APIs, so the browser sees the
// requests as same-origin (no CORS). Only the product search endpoint is
// exposed: proxying whole sites would let a store's HTML/JS run on our origin.

const { createProxyMiddleware } = require('http-proxy-middleware');

const STORES = {
  carrefour: 'https://www.carrefour.com.ar',
  dia: 'https://diaonline.supermercadosdia.com.ar',
  changomas: 'https://www.masonline.com.ar',
  jumbo: 'https://www.jumbo.com.ar',
  vea: 'https://www.vea.com.ar',
};

const SEARCH_PATH = '/api/catalog_system/pub/products/search';

module.exports = function (app) {
  Object.entries(STORES).forEach(([brand, target]) => {
    const prefix = `/proxy-api/${brand}`;
    app.use(
      prefix,
      (req, res, next) => {
        if (req.method === 'GET' && req.path === SEARCH_PATH) return next();
        return res.status(404).end();
      },
      createProxyMiddleware({
        target,
        changeOrigin: true,
        pathRewrite: { [`^${prefix}`]: '' },
        secure: true,
      })
    );
  });
};
