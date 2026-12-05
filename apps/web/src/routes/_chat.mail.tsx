import { createFileRoute } from "@tanstack/react-router";

import { MailView } from "../components/mail/MailView";

export const Route = createFileRoute("/_chat/mail")({ component: MailView });
