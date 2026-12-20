if (process.env.NOTCH_TEST_MEDIA) {
  process.argv[3] = "studio";
  await import("./tools-perf.mjs");
} else console.warn("Media performance NOT VERIFIED. Set NOTCH_TEST_MEDIA to the test kit bin directory.");
