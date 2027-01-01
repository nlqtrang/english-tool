import { z } from "zod";

// CSP forbids eval; stop zod's JIT probe.
z.config({ jitless: true });
