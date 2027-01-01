// Stub: Task 5 implements POST /token and POST /refresh.
export default {
  async fetch(): Promise<Response> {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  },
} satisfies ExportedHandler<Env>;
