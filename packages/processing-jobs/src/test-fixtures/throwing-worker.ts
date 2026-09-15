/**
 * RSP-2D test fixture: deliberately throws synchronously at module load,
 * simulating a genuinely uncaught worker exception (Worker's native
 * "error" event path), distinct from a structured
 * processing-jobs/error protocol message.
 */
throw new Error("RSP-2D fixture: deliberate uncaught worker exception.");
