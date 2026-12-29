// server/utils/route.js
/** Wraps a handler that returns its answer and throws `fail(status, message)` when something isn't allowed. */
export const route = (handler) => async (req, res, next) => {
  try {
    res.json({ success: true, ...(await handler(req, res)) });
  } catch (err) {
    if (err.expected) return res.status(err.statusCode).json({ success: false, message: err.message });
    if (err.name === "CastError") return res.status(400).json({ success: false, message: "That id isn't valid" });
    next(err);
  }
};
