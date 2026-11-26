export function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({
      success: false,
      error:
        'Payload exceeds the 64 KB signaling/metadata limit. File contents must be sent directly via WebRTC DataChannels, never to the server.',
    });
  }

  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    console.error('[NetDrop Server Error]', err);
  }

  return res.status(statusCode).json({
    success: false,
    error: err.message || 'Internal server error',
  });
}
