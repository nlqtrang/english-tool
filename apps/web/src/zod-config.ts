import { z } from "zod";

// CSP forbids eval; stop zod's JIT probe. Imported first so it runs before any module builds or parses a schema.
z.config({ jitless: true });
