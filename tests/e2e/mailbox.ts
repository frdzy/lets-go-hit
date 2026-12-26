/** Stands in for the email service, so the tests can read the sign-in codes. */
import { createServer } from "node:http";

const mails: { to: string[]; text: string }[] = [];

createServer((request, response) => {
  if (request.method === "GET") return void response.end(JSON.stringify(mails));
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    mails.push(JSON.parse(body));
    response.end("{}");
  });
}).listen(Number(process.env.MAILBOX_PORT), "127.0.0.1");
