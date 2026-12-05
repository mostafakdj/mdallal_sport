export default {
  async fetch(request, env) {

    const url = new URL(request.url);

    if (
      url.pathname === "/api/health" &&
      request.method === "GET"
    ) {
      return Response.json(
        {
          status: "ok",
          service: "mdallal-sport",
          version: "1.0.0"
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    return env.ASSETS.fetch(request);

  }
};
