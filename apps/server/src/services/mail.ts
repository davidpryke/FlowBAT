// MailService (API.md §4): nodemailer from MAIL_URL and the four handlebars
// templates (bodies are the messages.* strings of server/i18n/en.coffee).

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { UserDoc } from "@flowbat/core";
import Handlebars from "handlebars";
import nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";

export const TEMPLATES_DIR = fileURLToPath(new URL("../../templates/", import.meta.url));

type TemplateName = "newUserSubject" | "newUserHtml" | "resetPasswordSubject" | "resetPasswordHtml";

export interface MailMessage {
  from: string;
  to: string;
  subject: string;
  html: string;
}

/** share.getMailDomail(): the domain of MAIL_URL's user ("name%40domain"), else of BASE_URL. */
export function mailDomain(mailUrl: string | undefined, baseUrl: string): string {
  if (mailUrl) {
    const m = /\/\/(.+)%40(.+):(.+)@(.+):(\d+)/.exec(mailUrl);
    if (m?.[2]) return m[2];
    try {
      const user = decodeURIComponent(new URL(mailUrl).username);
      if (user.includes("@")) return user.slice(user.indexOf("@") + 1);
    } catch {
      /* not a URL */
    }
  }
  try {
    return new URL(baseUrl).hostname || "localhost";
  } catch {
    return "localhost";
  }
}

export class MailService {
  private readonly transport: Transporter | null;
  private readonly templates: Record<TemplateName, HandlebarsTemplateDelegate>;
  /** Every message handed to send() (also the skipped ones); tests read it. Capped. */
  readonly outbox: (MailMessage & { delivered: boolean })[] = [];

  constructor(
    private readonly opts: { mailUrl: string | undefined; baseUrl: string },
    private readonly log?: {
      info: (obj: unknown, msg?: string) => void;
      error: (obj: unknown, msg?: string) => void;
    },
    transport?: Transporter | null,
  ) {
    this.transport = transport !== undefined ? transport : opts.mailUrl ? nodemailer.createTransport(opts.mailUrl) : null;
    const load = (name: TemplateName): HandlebarsTemplateDelegate =>
      Handlebars.compile(readFileSync(TEMPLATES_DIR + name + ".hbs", "utf8"));
    this.templates = {
      newUserSubject: load("newUserSubject"),
      newUserHtml: load("newUserHtml"),
      resetPasswordSubject: load("resetPasswordSubject"),
      resetPasswordHtml: load("resetPasswordHtml"),
    };
  }

  get from(): string {
    return `"Postman (FlowBAT)" <herald@${mailDomain(this.opts.mailUrl, this.opts.baseUrl)}>`;
  }

  private get settings(): { baseUrl: string } {
    return { baseUrl: this.opts.baseUrl };
  }

  async sendNewUser(user: UserDoc, email: string, password: string): Promise<void> {
    const ctx = { user, email, password, settings: this.settings };
    await this.send({
      from: this.from,
      to: email,
      subject: this.templates.newUserSubject(ctx).trim(),
      html: this.templates.newUserHtml(ctx).trim(),
    });
  }

  async sendResetPassword(user: UserDoc, email: string, url: string): Promise<void> {
    const ctx = { user, url, settings: this.settings };
    await this.send({
      from: this.from,
      to: email,
      subject: this.templates.resetPasswordSubject(ctx).trim(),
      html: this.templates.resetPasswordHtml(ctx).trim(),
    });
  }

  /** Never throws: a mail failure must not fail the request (the original queued mails). */
  async send(message: MailMessage): Promise<void> {
    let delivered = false;
    // server/cron.coffee: fixture accounts (@flowbat.com) never get mail.
    if (/@flowbat\.com$/i.test(message.to)) {
      this.log?.info({ to: message.to }, "mail: skipping fixture address");
    } else if (!this.transport) {
      this.log?.info({ to: message.to, subject: message.subject }, "mail: MAIL_URL not set, not sending");
    } else {
      try {
        await this.transport.sendMail(message);
        delivered = true;
      } catch (err) {
        this.log?.error({ err, to: message.to }, "mail: sending failed");
      }
    }
    this.outbox.push({ ...message, delivered });
    if (this.outbox.length > 100) this.outbox.shift();
  }
}
