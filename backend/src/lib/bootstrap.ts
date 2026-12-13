// Runs first in server entrypoint so libuv threadpool sizes cleanly before scrypt/crypto work.
if (!process.env.UV_THREADPOOL_SIZE) {
  process.env.UV_THREADPOOL_SIZE = "16";
}
