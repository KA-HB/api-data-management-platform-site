# IT Service Desk email setup

Ticket email notifications are sent by the Vercel function at `/api/ticket-email`; provider credentials stay in Vercel environment variables and are never sent to the browser.

Choose one provider and configure the variables in the Vercel project's **Production** environment:

## Resend

- `IT_EMAIL_PROVIDER=resend`
- `RESEND_API_KEY=<Resend API key>`
- `IT_SUPPORT_FROM_EMAIL=<verified sender, such as IT Support <it-support@hayatbrown.com>>`

The sender domain must be verified in Resend.

## Microsoft Graph

- `IT_EMAIL_PROVIDER=microsoft-graph`
- `MS_GRAPH_TENANT_ID=<Entra tenant ID>`
- `MS_GRAPH_CLIENT_ID=<Entra application client ID>`
- `MS_GRAPH_CLIENT_SECRET=<Entra application client secret>`
- `IT_SUPPORT_FROM_EMAIL=<mailbox address used to send>`

The Entra application needs Microsoft Graph **Mail.Send** application permission with administrator consent. Scope the Exchange Online **Application Mail.Send** role to `kaleb.afework@hayatbrown.com` using Exchange Online RBAC for Applications. Do not also grant an unscoped organization-wide Entra `Mail.Send` permission: Microsoft treats Entra and Exchange RBAC grants as additive, which would remove the mailbox restriction. Exchange Online RBAC for Applications replaces the legacy Application Access Policies.

After configuration, an active service desk admin can use **Admin console → Send test email**. Each submitted ticket sends an email to `kaleb.afework@hayatbrown.com` with the ticket number, summary, category, priority, requester, and a link to the service desk. Ticket descriptions and screenshots are not included in email.

