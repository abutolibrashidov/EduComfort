import express from "express";

const METHODS = ["get", "post", "put", "patch", "delete", "all", "use"];

function wrap(fn) {
  if (typeof fn !== "function" || fn.length === 4) return fn;
  return function wrapped(req, res, next) {
    try {
      const out = fn(req, res, next);
      if (out && typeof out.then === "function") {
        out.then(
          (value) => {
            // Handlers may simply return a value, like FastAPI path functions
            if (value !== undefined && !res.headersSent) res.json(value);
          },
          next
        );
      } else if (out !== undefined && !res.headersSent && out !== res) {
        res.json(out);
      }
    } catch (err) {
      next(err);
    }
  };
}

/** express.Router whose handlers may be async and may return the response body. */
export function createRouter(options) {
  const router = express.Router({ mergeParams: true, ...options });
  for (const m of METHODS) {
    const original = router[m].bind(router);
    router[m] = (...args) => original(...args.map((a) => (Array.isArray(a) ? a.map(wrap) : wrap(a))));
  }
  return router;
}

/** Send a non-200 JSON status from a handler: `return status(res, 201, body)`. */
export function status(res, code, body) {
  res.status(code).json(body);
}
