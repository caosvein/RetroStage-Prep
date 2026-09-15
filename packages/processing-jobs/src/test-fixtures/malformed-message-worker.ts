/**
 * RSP-2D test fixture: posts one deliberately malformed (non-protocol)
 * message, then lets the worker exit naturally without ever posting a
 * valid processing-jobs/result or processing-jobs/error message. Proves
 * the runner safely ignores malformed messages rather than crashing or
 * misinterpreting them, and then still reports the subsequent unexpected
 * exit as FAILED.
 */
import { parentPort } from "node:worker_threads";

const port = parentPort;
if (port === null) {
  throw new Error("malformed-message-worker fixture must run inside a Worker thread.");
}

port.postMessage({ notAValidProcessingJobsMessage: true });
