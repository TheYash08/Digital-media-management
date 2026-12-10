const express = require('express');

// Express 4 does not catch errors thrown (or promises rejected) inside async
// handlers, so a failed database call would leave the request hanging.
// This returns a normal Router whose route and middleware functions are wrapped
// so any rejection is passed to next(err) and reaches the global error handler.

const wrap = (fn) => {
  if (typeof fn !== 'function' || fn.length === 4) return fn; // leave error handlers alone
  return (req, res, next) => {
    try {
      const result = fn(req, res, next);
      if (result && typeof result.then === 'function') result.catch(next);
    } catch (err) {
      next(err);
    }
  };
};

const METHODS = ['use', 'all', 'get', 'post', 'put', 'patch', 'delete'];

module.exports = function asyncRouter(options) {
  const router = express.Router(options);
  for (const method of METHODS) {
    const original = router[method].bind(router);
    router[method] = (...args) => original(...args.map(arg => (Array.isArray(arg) ? arg.map(wrap) : wrap(arg))));
  }
  return router;
};
