/** Stands in for the email service and for Meta, so the tests can read the sign-in codes and the chats. */
import { createServer } from "node:http";

/** The text of a message on WhatsApp is deeper inside, see lib/whatsapp.ts. */
const mails: unknown[] = [];

createServer((request, response) => {
  if (request.method === "GET") return void response.end(JSON.stringify(mails));
  let body = "";
  request.on("data", (part) => (body += part));
  request.on("end", () => {
    mails.push(JSON.parse(body));
    response.end("{}");
  });
}).listen(Number(process.env.MAILBOX_PORT), "127.0.0.1");
