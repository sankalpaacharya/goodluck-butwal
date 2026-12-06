import openNext from "./.open-next/worker.js";

export { DOQueueHandler, DOShardedTagCache } from "./.open-next/worker.js";

const worker = {
  fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.hostname === "www.goodluck.services") {
      url.protocol = "https:";
      url.hostname = "goodluck.services";
      url.port = "";
      return Response.redirect(url, 301);
    }

    return openNext.fetch(request, env, ctx);
  },
};

export default worker;
