# 238 automation use cases for VirtuosoBuild

★ marks the first batch to build. **Free** means every app in it is on the free list; **Paid** means at least one app needs a paid plan.

## Marketing (28)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 1 | ★ Webinar sign-up: Zoom registration and confirmation | Register each person for your Zoom webinar call and email them the details right away. | Typeform: new submission | Zoom: create meeting registrant → Gmail: send email | Paid |
| 2 | ★ New form lead to Mailchimp with the right tag | Add each form lead to your audience and tag them by what they asked about. | Tally: new submission | AI: classify → Mailchimp: add member to list → Mailchimp: add subscriber to tag | Free |
| 3 | Lead magnet delivery by email | Send the guide the moment someone asks for it, and save their details. | Forms: form submission | Gmail: send email → Google Sheets: insert row | Free |
| 4 | Weekly Search Console report | Get a plain-language summary of your search clicks and top pages every Monday. | Schedule: every week | Google Search Console: search analytics → AI: generate text → Gmail: send email | Paid |
| 5 | Search clicks logged to a sheet every day | Keep your own search history in a sheet, so you can look back further. | Schedule: every day | Google Search Console: search analytics → Google Sheets: insert row | Paid |
| 6 | Mailchimp campaign results to Slack | Share opens and clicks a day after each campaign goes out. | Mailchimp: new campaign | Delay: delay for → Mailchimp: get campaign report → Slack: send channel message | Free |
| 7 | ★ Mailchimp unsubscribes to a sheet | Keep a running list of who left, so you can spot patterns. | Mailchimp: unsubscribe | Google Sheets: insert row | Free |
| 8 | Clicked a pricing link: alert sales | Tell sales when a subscriber clicks a link that shows buying interest. | Mailchimp: link clicked | only if it matches → Slack: send channel message | Free |
| 9 | HubSpot form lead to a welcome email | Reply to new HubSpot form leads while you're still on their mind. | HubSpot: new form submission | AI: generate text → Gmail: request approval in mail → Gmail: send email → Slack: send channel message | Paid |
| 10 | Facebook lead to HubSpot and a text | Create the contact and text the lead within a minute. | Facebook Leads: new lead | HubSpot: create or update contact → Twilio: send sms | Paid |
| 11 | Facebook leads backed up to Google Sheets | Keep a copy of every Facebook lead in a sheet your whole team can open. | Facebook Leads: new lead | Google Sheets: insert row | Paid |
| 12 | Facebook lead to ActiveCampaign | Add new leads to ActiveCampaign and start the right follow-up. | Facebook Leads: new lead | ActiveCampaign: create contact → ActiveCampaign: add contact to automation | Paid |
| 13 | Typeform answers to Klaviyo profiles | Turn quiz answers into profiles you can send better emails to. | Typeform: new submission | Klaviyo: create or update profile → Klaviyo: add profile to list | Paid |
| 14 | New beehiiv subscriber to HubSpot | Keep newsletter readers and your CRM in step. | beehiiv: new subscription confirmed | HubSpot: create or update contact | Paid |
| 15 | Kit purchase: thank-you email and sheet row | Thank each buyer and log the sale in one go. | Kit: webhook purchase created | Gmail: send email → Google Sheets: insert row | Paid |
| 16 | Newsletter bounce cleanup list | Collect bounced addresses in a sheet, so you can clean your list. | Kit: webhook subscriber bounced | Google Sheets: insert row | Paid |
| 17 | Brevo hard bounce alert | Know when an address bounces, before it hurts your sender reputation. | Brevo: email bounced | Google Sheets: insert row → Slack: send channel message | Paid |
| 18 | Mailgun complaint alert | Hear about spam complaints as they happen. | Mailgun: new complaint event | Slack: send channel message → Google Sheets: insert row | Paid |
| 19 | Check emails before they join your list | Validate each new address first, so fake ones stay out. | Webhook: catch webhook | ZeroBounce: validate email → only if it matches → Mailchimp: add member to list | Paid |
| 20 | Event QR codes for every sign-up | Create a QR code for each guest and email it to them. | Google Forms: new response | QR Code: text to qrcode → Gmail: send email | Free |
| 21 | Short links from a sheet | Add a long link to a sheet and get a tracked short link back. | Google Sheets: new row added | Bitly: create bitlink → Google Sheets: update row | Paid |
| 22 | Weekly competitor page check | Read a competitor's page each week and get a summary of what it says now. | Schedule: every week | Browserless: get page content → AI: generate text → Slack: send channel message | Paid |
| 23 | Competitor blog watch | See a short summary each time a competitor publishes. | RSS: new item | AI: generate text → Slack: send channel message | Free |
| 24 | Monthly marketing report in Google Docs | Turn your numbers sheet into a written report each month. | Schedule: every month | Google Sheets: find rows → AI: generate text → Google Docs: create document → Gmail: send email | Free |
| 25 | Survey answers sorted by theme | Group open answers by theme, so you can see what people care about. | Surveymonkey: new response | AI: classify → Google Sheets: insert row | Paid |
| 26 | ★ New review on Google: alert and reply draft | See every new Google review with a reply you can edit and approve. | Google Business Profile: new review | AI: generate text → Approval: wait for approval → Google Business Profile: create reply | Paid |
| 27 | Happy review to a social post draft | Turn a 5-star review into a post you can check and share. | Google Business Profile: new review | only if it matches → AI: generate text → Notion: create database item | Paid |
| 28 | Drip campaign finished: hand off to sales | Create a deal when someone finishes your email course. | Drip: completed campaign | Pipedrive: create person → Pipedrive: create deal | Paid |

## Sales (32)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 29 | ★ New lead gets an instant reply draft | Write a personal first reply for each new lead, ready for you to check. | Typeform: new submission | AI: generate text → Gmail: request approval in mail → Gmail: send email → Slack: send channel message | Free |
| 30 | ★ Score new leads and route hot ones | Sort leads into hot, warm and cold, then alert sales about hot ones. | Forms: form submission | AI: classify → only if it matches → Slack: send channel message → Google Sheets: insert row | Free |
| 31 | New Calendly booking to HubSpot | Create or update the contact each time someone books a call. | Calendly: invitee created | HubSpot: create or update contact → Slack: send channel message | Paid |
| 32 | ★ Calendly booking: meeting brief before the call | Look up the company and send yourself a short brief. | Calendly: invitee created | Apollo: match person → AI: generate text → Gmail: send email | Paid |
| 33 | Canceled call: offer a new time | Send a friendly note with your booking link when someone cancels. | Calendly: invitee canceled | Gmail: send email → Google Sheets: insert row | Free |
| 34 | Pipedrive deal won: start onboarding | Open an onboarding board card and tell the team when a deal is won. | Pipedrive: updated deal stage | only if it matches → Trello: create card → Slack: send channel message | Paid |
| 35 | Pipedrive deal won: create the invoice | Draft a Xero invoice as soon as a deal is won. | Pipedrive: updated deal stage | only if it matches → Xero: find or create contact → Xero: create invoice | Paid |
| 36 | HubSpot deal reaches proposal: create the PandaDoc | Fill in your proposal template when a deal hits the proposal stage. | HubSpot: deal stage updated | only if it matches → PandaDoc: create document from template → Slack: send channel message | Paid |
| 37 | Signed proposal: move the deal and celebrate | Mark the deal won and tell the team when a proposal is signed. | PandaDoc: document completed | HubSpot: update deal → Slack: send channel message | Paid |
| 38 | Signed contract to Google Drive | Save each signed contract to the right folder. | PandaDoc: document completed | PandaDoc: download document → Google Drive: upload gdrive file | Paid |
| 39 | DocuSign contract declined: alert the owner | Find out right away, so you can call while it's fresh. | DocuSign: recipient declined | Slack: send direct message | Paid |
| 40 | New Salesforce lead to Slack | Post new leads where your sales team already talks. | Salesforce: new lead | Slack: send channel message | Paid |
| 41 | Enrich new HubSpot contacts | Add company size and industry to each new contact. | HubSpot: new contact | Apollo: enrich company → HubSpot: update contact | Paid |
| 42 | New Salesforce lead: add company details | Look up the company and add what you find to the lead. | Salesforce: new lead | Hunter: enrich company → Salesforce: create note | Paid |
| 43 | ★ Stale Pipedrive deals reminder | Get a message when a deal matches your "no recent activity" filter. | Pipedrive: deal matching filter | Slack: send direct message | Paid |
| 44 | Weekly pipeline summary | Get a short written summary of your deals sheet each Friday. | Schedule: every week | Google Sheets: find rows → AI: generate text → Slack: send channel message | Free |
| 45 | Lead list in Sheets to Lemlist | Add rows in a sheet and start an outreach campaign for each person. | Google Sheets: new row added | Hunter: verify email → only if it matches → Lemlist: add lead to acampaign | Paid |
| 46 | Lemlist reply to your CRM | Log replies in Pipedrive, so the whole team sees them. | Lemlist: new activity | only if it matches → Pipedrive: find person → Pipedrive: create note | Paid |
| 47 | Missed call: text back right away | Send a friendly text when a call comes in, so the caller knows you'll ring back. | Twilio: new call | Twilio: send sms → Slack: send channel message | Paid |
| 48 | Text message lead to HubSpot | Turn incoming texts into contacts with notes. | Twilio: new incoming sms | AI: extract fields → HubSpot: create or update contact → Slack: send channel message | Paid |
| 49 | WhatsApp inquiry to your CRM | Pull the name and need from a WhatsApp message and create a lead. | WhatsApp: new incoming message | AI: extract fields → Pipedrive: create person → Pipedrive: create lead | Paid |
| 50 | ★ Gmail inquiry to CRM | Label an email as a lead and have the contact created for you. | Gmail: new labeled email | AI: extract fields → HubSpot: create or update contact → Google Sheets: insert row | Paid |
| 51 | Outlook inquiry to Pipedrive | Turn emails in one folder into leads. | Microsoft Outlook: new email in folder | AI: extract fields → Pipedrive: create person → Pipedrive: create lead | Paid |
| 52 | Company domains in Airtable: add company details | Drop company domains in Airtable and get company details back. | Airtable: new record | Apollo: enrich company → Airtable: update record | Paid |
| 53 | Close: new lead gets a first task | Make sure every new lead has someone calling within a day. | Close: new lead created | Asana: create task → Slack: send channel message | Paid |
| 54 | Zoho CRM new contact to Mailchimp | Keep your newsletter list in step with your CRM. | Zoho CRM: new contact | Mailchimp: add member to list | Paid |
| 55 | Copper opportunity stage change to Slack | Let the team follow big deals as they move. | Copper: updated opportunity stage | Slack: send channel message | Paid |
| 56 | Freshsales new deal to a project board | Give delivery an early look at what's coming. | Freshsales: new deal | Trello: create card | Paid |
| 57 | Quote request to a priced draft | Pull the details from a quote form and draft the reply for approval. | Jotform: new submission | AI: extract fields → AI: generate text → Approval: wait for approval → Gmail: send email | Free |
| 58 | Follow-up three days after a proposal | Send a gentle nudge a few days after a proposal goes out. | PandaDoc: document state changed | only if it matches → Delay: delay for → Gmail: request approval in mail → Gmail: send email | Paid |
| 59 | Lost deal: ask why | Send a short, kind survey when a deal is lost. | Pipedrive: updated deal | only if it matches → Delay: delay for → Gmail: send email | Paid |
| 60 | Meeting notes to your CRM | Save a notes doc and have next steps added to the deal. | Google Docs: new document | Google Docs: read document → AI: generate text → Pipedrive: find deal → Pipedrive: create note | Paid |

## Payments & finance (26)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 61 | ★ New Stripe payment to Slack | Share each sale with the team as it comes in. | Stripe: new payment | Slack: send channel message | Paid |
| 62 | Daily sales summary from your payments sheet | Get yesterday's total in one short message each morning. | Schedule: every day | Google Sheets: find rows → Data Summarizer: calculate sum → Slack: send channel message | Free |
| 63 | ★ Stripe dispute: alert and evidence checklist | Hear about disputes right away, with a list of what to gather. | Stripe: new dispute | Slack: send channel message → Trello: create card | Paid |
| 64 | Canceled subscription: save attempt | Send a kind note asking what went wrong, and log the reason. | Stripe: canceled subscription | Gmail: request approval in mail → Gmail: send email → Google Sheets: insert row | Paid |
| 65 | New Stripe customer to HubSpot | Keep paying customers marked in your CRM. | Stripe: new customer | HubSpot: create or update contact | Paid |
| 66 | New Stripe subscription: welcome steps | Send a welcome email and open an onboarding task. | Stripe: new subscription | Gmail: send email → Asana: create task | Paid |
| 67 | Large payment alert | Get a message only when a payment is above your chosen amount. | Stripe: new payment | only if it matches → Slack: send direct message | Paid |
| 68 | Refund log | Keep every refund in one sheet, with the reason. | Stripe: new refund | Google Sheets: insert row | Paid |
| 69 | Stripe payment to QuickBooks | Record each payment, so bookkeeping stays current. | Stripe: new payment | QuickBooks: find customer → QuickBooks: record payment | Paid |
| 70 | Stripe payment to a Xero invoice | Create the matching Xero invoice for each payment. | Stripe: new payment | Xero: find or create contact → Xero: create invoice | Paid |
| 71 | ★ Receipts in Gmail to a sheet | Read receipts from your inbox and log date, seller and total. | Gmail: new attachment | PDF: extract text → AI: extract fields → Google Sheets: insert row | Free |
| 72 | Bills by email to Xero | Turn emailed bills into draft bills, once you approve them. | Microsoft Outlook: new attachment | PDF: extract text → AI: extract fields → Approval: wait for approval → Xero: create bill | Paid |
| 73 | Bills by email to QuickBooks | Read each bill, check it with you, then create it. | Gmail: new attachment | PDF: extract text → AI: extract fields → Approval: wait for approval → QuickBooks: create bill | Paid |
| 74 | Receipts saved by month in Drive | File every receipt in the right folder without lifting a finger. | Gmail: new attachment | Google Drive: create new gdrive folder → Google Drive: upload gdrive file | Free |
| 75 | Overdue Xero invoices: weekly list | See who owes you money every Monday morning. | Schedule: every week | Xero: get aged receivables → AI: generate text → Gmail: send email | Paid |
| 76 | Overdue invoice reminder emails | Write a polite reminder for each late invoice, and send it once you approve. | Schedule: every week | Xero: search invoices → only if it matches → AI: generate text → Gmail: request approval in mail → Gmail: send email | Paid |
| 77 | Xero payment received: thank the client | Send a short thank-you when an invoice is paid. | Xero: new payment | Xero: get contact → Gmail: send email | Paid |
| 78 | New Xero bill needs approval | Ask a manager to approve a bill from Slack. | Xero: new bill | Slack: request approval message → Google Sheets: insert row | Paid |
| 79 | Expense form with approval | Collect expenses, get a yes or no, and log the answer. | Google Forms: new response | Approval: wait for approval → Google Sheets: insert row → Gmail: send email | Free |
| 80 | New QuickBooks invoice to Slack | Keep account managers in the loop on billing. | QuickBooks: new invoice | Slack: send channel message | Paid |
| 81 | Invoice from tracked hours | Turn last month's hours into a draft invoice. | Schedule: every month | Harvest: reports uninvoiced → Invoice Ninja: create invoice → Slack: send channel message | Paid |
| 82 | Monthly profit and loss summary | Get your monthly numbers explained in plain words. | Schedule: every month | Xero: get profit and loss → AI: generate text → Gmail: send email | Paid |
| 83 | Recurring client invoice each month | Create and send the same invoice on a set day. | Schedule: every month | Google Sheets: find rows → Xero: create invoice → Xero: send invoice email | Paid |
| 84 | Purchase request approval | Route purchase requests to the right person, then log the decision. | Forms: form submission | only if it matches → Approval: wait for approval → Google Sheets: insert row → Slack: send channel message | Free |
| 85 | Lemon Squeezy failed payment follow-up | Email customers a friendly heads-up when a payment fails. | Lemon Squeezy: subscription payment failed | Gmail: send email → Slack: send channel message | Paid |
| 86 | New Square payment to Google Sheets | Keep in-person sales next to your online ones. | Square: new payment | Google Sheets: insert row | Paid |

## Support (24)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 87 | ★ Sort support emails by topic | Label each email as billing, bug, question or other. | Gmail: new email received | AI: classify → Gmail: add label to email | Free |
| 88 | ★ Support email to a reply draft | Draft an answer for each support email, ready for you to edit. | Gmail: new labeled email | AI: generate text → Gmail: create draft reply | Free |
| 89 | Urgent Gmail message to Slack | Spot angry or urgent emails and alert the team. | Gmail: new email received | AI: classify → only if it matches → Slack: send channel message | Free |
| 90 | Outlook support email to Zendesk | Turn emails in your support folder into tickets. | Microsoft Outlook: new email in folder | Zendesk: create ticket | Paid |
| 91 | New Zendesk ticket: tag by topic | Tag new tickets, so they land in the right view. | Zendesk: new ticket | AI: classify → Zendesk: add tag to ticket | Paid |
| 92 | Zendesk reply draft as a private note | Give agents a head start with a draft they can edit. | Zendesk: new ticket | AI: generate text → Zendesk: add comment to ticket | Paid |
| 93 | Zendesk bug to GitHub issue | Create a GitHub issue when a ticket is tagged as a bug. | Zendesk: tag added to ticket | only if it matches → AI: generate text → GitHub: create issue | Paid |
| 94 | Zendesk bug to Linear | Send bugs to engineering with the ticket link attached. | Zendesk: tag added to ticket | only if it matches → Linear: create issue | Paid |
| 95 | VIP customer ticket alert | Tell the account manager when a key customer needs help. | Zendesk: new ticket | HubSpot: find contact → only if it matches → Slack: send direct message | Paid |
| 96 | Weekly support themes report | Learn what customers asked about most this week. | Schedule: every week | Zendesk: find tickets → AI: generate text → Slack: send channel message | Paid |
| 97 | Intercom chat to a Slack channel | Let the whole team see new chats. | Intercom: new conversation from user | Slack: send channel message | Paid |
| 98 | Low Intercom rating: follow up fast | Alert a manager when a customer leaves a low rating. | Intercom: conversation rated | only if it matches → Slack: send channel message → Asana: create task | Paid |
| 99 | Intercom feature request to Notion | Collect feature ideas in one place, with who asked. | Intercom: conversation part tagged | only if it matches → AI: generate text → Notion: create database item | Paid |
| 100 | Help Scout conversation: draft reply note | Add a suggested answer as a note for your team. | Help Scout: conversation created | AI: generate text → Help Scout: add note | Paid |
| 101 | Front message sorting | Tag new Front messages by topic. | Front: new inbound message | AI: classify → Front: add conversation tags | Paid |
| 102 | Crisp chat to HubSpot | Save people who chat with you as contacts. | Crisp: new conversation | Crisp: find user profile → HubSpot: create or update contact | Paid |
| 103 | WhatsApp question: reply outside hours | Let people know when you'll be back. | WhatsApp: new incoming message | only if it matches → WhatsApp: send message | Paid |
| 104 | WhatsApp support log | Keep a sheet of every WhatsApp question and its topic. | WhatsApp: new incoming message | AI: classify → Google Sheets: insert row | Paid |
| 105 | Telegram question to your team | Pass questions from your bot to Slack. | Telegram: new telegram message | Slack: send channel message → Telegram: send text message | Free |
| 106 | Discord question to a help board | Turn questions in a Discord channel into cards. | Discord: new message | AI: classify → only if it matches → Trello: create card | Free |
| 107 | Refund request with approval | Collect refund requests, approve them, then send the refund. | Forms: form submission | Approval: wait for approval → Stripe: create refund → Gmail: send email | Paid |
| 108 | Solved ticket: ask for a review | Ask happy customers for a Google review a day later. | Zendesk: updated ticket | only if it matches → Delay: delay for → Gmail: send email | Paid |
| 109 | IT help desk from Microsoft Teams | Turn requests in a Teams channel into Freshservice tickets. | Microsoft Teams: new channel message | AI: classify → Freshservice: create ticket | Paid |
| 110 | Common questions to a help article draft | Turn a good answer into a draft help article. | Slack: new saved message | AI: generate text → Intercom: create article | Paid |

## Operations (28)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 111 | ★ Daily team digest in Slack | Send today's meetings and tasks to the team each morning. | Schedule: every day | Google Calendar: get events → AI: generate text → Slack: send channel message | Free |
| 112 | ★ Form to Notion database | Save every form answer as a Notion item. | Google Forms: new response | Notion: create database item | Free |
| 113 | Tally form to Airtable | Send form answers straight to your base. | Tally: new submission | Airtable: create record | Free |
| 114 | Slack message to Trello | Save a Slack message and have it become a card. | Slack: new saved message | Trello: create card | Free |
| 115 | Slack reaction to an Asana task | React with an emoji to turn a message into a task. | Slack: new reaction added | Slack: get message → Asana: create task | Free |
| 116 | Email to an Asana task | Label an email and get a task with the details. | Gmail: new labeled email | AI: extract fields → Asana: create task | Free |
| 117 | Email to a ClickUp task | Turn flagged emails into tasks, with a short summary. | Microsoft Outlook: new email in folder | AI: generate text → ClickUp: create task | Free |
| 118 | New Drive file to Slack | Tell the team when a file lands in a shared folder. | Google Drive: new file | Slack: send channel message | Free |
| 119 | New OneDrive file to Teams | Post new files in the right Teams channel. | OneDrive: new file | Microsoft Teams: send channel message | Free |
| 120 | Copy new Drive files to Dropbox | Keep a second copy of important files. | Google Drive: new file | Google Drive: read file → Dropbox: upload dropbox file | Paid |
| 121 | Back up a Google Sheet every week | Save a dated copy, so mistakes are easy to undo. | Schedule: every week | Google Drive: duplicate file | Free |
| 122 | Gmail attachments to Google Drive | Save attachments to a folder as they arrive. | Gmail: new attachment | Google Drive: upload gdrive file | Free |
| 123 | Outlook attachments to SharePoint | File attachments where the whole team can find them. | Microsoft Outlook: new attachment | SharePoint: upload file | Paid |
| 124 | ★ Meeting notes to action items | Turn a notes doc into tasks with owners. | Google Docs: new document | Google Docs: read document → AI: extract fields → Asana: create task → Slack: send channel message | Free |
| 125 | Trello due date reminder | Message the owner before a card is due. | Trello: deadline | Slack: send direct message | Free |
| 126 | Monday item status change to Slack | Share progress without asking for updates. | Monday: specific column updated | Slack: send channel message | Free |
| 127 | ClickUp weekly project update | Share a short update from your open tasks each Friday. | Schedule: every week | ClickUp: list workspace tasks → AI: generate text → Slack: send channel message | Free |
| 128 | Notion item updated: tell the owner | Send a message when an item changes status. | Notion: updated database item | only if it matches → Slack: send direct message | Free |
| 129 | Airtable record to a Google Doc | Fill a document template from a record. | Airtable: new record | Google Docs: create document based on template → Airtable: update record | Free |
| 130 | Sheet row to a PDF | Create a PDF from each new row and email it. | Google Sheets: new row added | Google Docs: create document based on template → Google Drive: save file as pdf → Gmail: send email | Free |
| 131 | Low stock alert from a sheet | Get a message when a count drops below your limit. | Google Sheets: google sheets new or updated row | only if it matches → Slack: send channel message | Free |
| 132 | Contract renewal reminders | Get a heads-up 30 days before a contract renews. | Schedule: every day | Google Sheets: find rows → Date Helper: difference → only if it matches → Gmail: send email | Free |
| 133 | Vendor onboarding | Collect vendor details, approve them and create the contact. | Jotform: new submission | Approval: wait for approval → Xero: create contact → Gmail: send email | Paid |
| 134 | Document approval before sharing | Get a yes from the right person before a file goes out. | Google Drive: new file | Approval: wait for approval → Google Drive: update permissions → Gmail: send email | Free |
| 135 | Website uptime check | Check your site on a schedule and hear about problems. | Schedule: every x minutes | HTTP: send request → only if it matches → Slack: send channel message | Free |
| 136 | Excel row to a Teams message | Share new rows with the team as they appear. | Excel: new row | Microsoft Teams: send channel message | Free |
| 137 | Combine monthly PDFs | Merge a month of PDFs into one file for your records. | Schedule: every month | Google Drive: list files → Google Drive: read file → PDF: merge pdfs → Google Drive: upload gdrive file | Free |
| 138 | Smartsheet row to Jira | Turn project plan rows into issues. | Smartsheet: new row added | Jira: create issue | Paid |

## E-commerce (22)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 139 | ★ New Shopify order to Slack and Sheets | Share each order and keep a running log. | Shopify: new paid order | Slack: send channel message → Google Sheets: insert row | Paid |
| 140 | Shopify abandoned checkout: follow up | Send a friendly reminder a few hours later. | Shopify: new abandoned checkout | Delay: delay for → Gmail: send email | Paid |
| 141 | Big Shopify order alert | Hear about large orders, so you can pack them with care. | Shopify: new paid order | only if it matches → Slack: send channel message | Paid |
| 142 | First-time Shopify customer to Klaviyo | Start your welcome emails for new buyers. | Shopify: new customer | Klaviyo: create or update profile → Klaviyo: add profile to list | Paid |
| 143 | Canceled Shopify order: ask why | Send a short question and log the answer. | Shopify: new cancelled order | Gmail: send email → Google Sheets: insert row | Paid |
| 144 | Review request after delivery | Ask for a review two weeks after an order. | Shopify: new paid order | Delay: delay for → Gmail: send email | Paid |
| 145 | Shopify order to Xero | Create the invoice for each paid order. | Shopify: new paid order | Xero: find or create contact → Xero: create invoice | Paid |
| 146 | Shopify product update to a sheet | Keep a product list your team can filter. | Shopify: updated product | Google Sheets: find or create row | Paid |
| 147 | Daily Shopify sales summary | Add up yesterday's orders from your order log each morning. | Schedule: every day | Google Sheets: find rows → Data Summarizer: calculate sum → Slack: send channel message | Free |
| 148 | Repeat buyer thank-you | Send a personal note on a customer's third order. | Shopify: new paid order | Shopify: get customer → only if it matches → AI: generate text → Gmail: request approval in mail → Gmail: send email | Paid |
| 149 | Order risk check by hand | Pause large first orders until someone has looked. | Shopify: new order | only if it matches → Slack: request approval message → Shopify: update order | Paid |
| 150 | New WooCommerce order to Google Sheets | Log every order with items and total. | WooCommerce: order created | Google Sheets: insert row | Paid |
| 151 | WooCommerce order to a packing board | Give your packing team a card for each order. | WooCommerce: order created | Trello: create card | Paid |
| 152 | New WooCommerce customer to Mailchimp | Grow your list with people who already buy. | WooCommerce: customer created | Mailchimp: add member to list | Paid |
| 153 | WooCommerce order text update | Text the customer when their order status changes. | WooCommerce: order updated | only if it matches → Twilio: send sms | Paid |
| 154 | BigCommerce abandoned cart email | Bring back shoppers who left something behind. | BigCommerce: abandoned cart | Delay: delay for → Gmail: send email | Paid |
| 155 | BigCommerce shipment: tell the customer | Send a warm shipping note with the details. | BigCommerce: shipment created | BigCommerce: get order → Gmail: send email | Paid |
| 156 | Lemon Squeezy order: thank-you email and Discord post | Thank each buyer by email and share the sale with your team. | Lemon Squeezy: order created | Gmail: send email → Discord: send message webhook | Paid |
| 157 | Square order to a kitchen channel | Send new orders to Telegram, so the team sees them at once. | Square: new order | Telegram: send text message | Paid |
| 158 | Square customer to Mailchimp | Invite in-person customers to your newsletter list. | Square: new customer | Mailchimp: add member to list | Paid |
| 159 | Supplier order email from a sheet | Draft the supplier email when stock runs low. | Google Sheets: google sheets new or updated row | only if it matches → AI: generate text → Approval: wait for approval → Gmail: send email | Free |
| 160 | Product descriptions from a sheet | Add product facts and get a description to edit. | Google Sheets: new row added | AI: generate text → Google Sheets: update row | Free |

## HR & hiring (16)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 161 | ★ Job application to a hiring board | Save each applicant as a card, with a short summary. | Typeform: new submission | AI: generate text → Trello: create card → Slack: send channel message | Free |
| 162 | ★ New hire first-week task | Create the first-week task when you add a new hire. | Google Sheets: new row added | Asana: create task → Gmail: send email → Slack: send channel message | Free |
| 163 | New hire accounts request | Ask IT for accounts with one form. | Forms: form submission | Jira: create issue → Slack: send channel message | Paid |
| 164 | Time-off request with approval | Get a yes or no, then add it to the team calendar. | Google Forms: new response | Approval: wait for approval → Google Calendar: create google calendar event → Gmail: send email | Free |
| 165 | Interview booked: brief the interviewer | Send the candidate's details before the call. | Calendly: invitee created | Airtable: find record → AI: generate text → Slack: send direct message | Free |
| 166 | Resume emails to a sheet | Pull name, role and contact details from resumes. | Gmail: new attachment | PDF: extract text → AI: extract fields → Google Sheets: insert row | Free |
| 167 | Application received email | Thank every applicant right away. | Jotform: new submission | Gmail: send email → Airtable: create record | Free |
| 168 | Offer letter for signature | Fill in the offer letter and send it to sign. | Airtable: updated record | only if it matches → PandaDoc: create document from template → PandaDoc: send document | Paid |
| 169 | Signed offer: start onboarding | Kick off onboarding when the offer is signed. | DocuSign: envelope completed | Asana: create task → Slack: send channel message → Gmail: send email | Paid |
| 170 | Birthday and work anniversary messages | Never miss a teammate's big day. | Schedule: every day | Google Sheets: find rows → only if it matches → Slack: send channel message | Free |
| 171 | Weekly team pulse survey | Send a short check-in link each Friday. | Schedule: every week | Slack: send channel message | Free |
| 172 | Pulse survey summary | Summarize answers without names, so people can be honest. | Google Forms: new response | AI: classify → Google Sheets: insert row | Free |
| 173 | 30-60-90 day check-in invites | Book check-ins as soon as a new hire starts. | Notion: new database item | Google Calendar: create google calendar event → Gmail: send email | Free |
| 174 | Leaving checklist | Create tasks for handover, devices and accounts. | Forms: form submission | Trello: create card → Slack: send channel message → Gmail: send email | Free |
| 175 | Timesheet reminder | Remind people who haven't logged hours this week. | Schedule: every week | Clockify: find time entry → only if it matches → Slack: send direct message | Paid |
| 176 | Policy update: ask people to confirm | Email a new policy and ask everyone to confirm they read it. | Google Drive: new file | Google Sheets: find rows → Gmail: send email | Free |

## Product & engineering (18)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 177 | GitHub release to Slack | Share release notes with the whole company. | GitHub: new release | AI: generate text → Slack: send channel message | Paid |
| 178 | GitHub release to a changelog post | Turn release notes into a draft blog post. | GitHub: new release | AI: generate text → WordPress: create post | Paid |
| 179 | GitHub review request reminder | Message the reviewer, so pull requests keep moving. | GitHub: new review request | Slack: send direct message | Paid |
| 180 | Jira issue assigned: direct message | Tell people when something lands on their plate. | Jira: issue assigned | Slack: send direct message | Paid |
| 181 | Jira issue done: tell the customer | Let support reply once the fix is out. | Jira: updated issue status | only if it matches → Zendesk: add comment to ticket → Slack: send channel message | Paid |
| 182 | Linear issue done to Slack | Celebrate finished work as it happens. | Linear: updated issue | only if it matches → Slack: send channel message | Paid |
| 183 | Finished Linear issues log | Keep a list of what shipped, ready for your next release note. | Linear: updated issue | only if it matches → Google Sheets: insert row | Paid |
| 184 | Bug report form to Linear | Turn a form into a clear, tagged issue. | Tally: new submission | AI: classify → Linear: create issue | Paid |
| 185 | Bug report form to Jira | Collect bug reports with all the details you need. | Typeform: new submission | AI: generate text → Jira: create issue | Paid |
| 186 | GitLab issue to Slack | Post new issues in the team channel. | GitLab: project issue event | Slack: send channel message | Paid |
| 187 | New Supabase user: welcome email | Greet new sign-ups by email. | Supabase: new row | Gmail: send email → Slack: send channel message | Paid |
| 188 | New Supabase user to HubSpot | Send sign-ups to your CRM. | Supabase: new row | HubSpot: create or update contact | Paid |
| 189 | New Postgres row to Google Sheets | Share database rows with people who don't use SQL. | Postgres: new row | Google Sheets: insert row | Paid |
| 190 | Daily numbers from your database | Run a query each morning and post the result. | Schedule: every day | Postgres: run query → Slack: send channel message | Paid |
| 191 | BigQuery weekly numbers | Run your key query each week and get a summary. | Schedule: every week | BigQuery: run query → AI: generate text → Gmail: send email | Paid |
| 192 | Feature request form to Notion | Save ideas and group similar ones. | Forms: form submission | AI: classify → Notion: create database item | Free |
| 193 | Error webhook to an issue | Open an issue when your app reports an error. | Webhook: catch webhook | AI: generate text → GitHub: create issue → Slack: send channel message | Paid |
| 194 | Dynamics opportunity to Teams | Keep the product team close to customer needs. | Dynamics CRM: new opportunity | Microsoft Teams: send channel message | Paid |

## Content & social (18)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 195 | ★ Blog post to social drafts | Write LinkedIn and X drafts for each new post, ready to approve. | WordPress: new post | AI: generate text → Approval: wait for approval → LinkedIn: create company update → X: create tweet | Paid |
| 196 | Blog post to LinkedIn | Share new posts on your company page, once you approve. | RSS: new item | AI: generate text → Approval: wait for approval → LinkedIn: create company update | Paid |
| 197 | Blog post to your Facebook page | Post each new article with a short intro. | WordPress: new post | AI: generate text → Facebook Pages: create post | Paid |
| 198 | Blog post to Pinterest | Create a pin for each new article. | RSS: new item | Pinterest: create pin | Paid |
| 199 | Blog post to a newsletter draft | Start your next newsletter with the latest post. | RSS: new item | AI: generate text → Mailchimp: create campaign | Free |
| 200 | ★ Content calendar in Sheets to social | Post from a sheet on the day you planned. | Schedule: every day | Google Sheets: find rows → only if it matches → Facebook Pages: create post → LinkedIn: create company update | Paid |
| 201 | Notion draft approved: publish to WordPress | Change a status in Notion to create the WordPress draft. | Notion: updated database item | only if it matches → Notion: get page or block children → WordPress: create post | Free |
| 202 | Google Doc to WordPress draft | Move finished docs to your site without copying and pasting. | Google Drive: new file | Google Docs: read document → WordPress: create post | Free |
| 203 | Google Sheets row to Webflow item | Add a row and get a new CMS item. | Google Sheets: new row added | Webflow: create collection item | Paid |
| 204 | New YouTube video to Discord and Slack | Tell your community when a video goes live. | YouTube: new video | Discord: send message webhook → Slack: send channel message | Paid |
| 205 | New YouTube video to a blog draft | Turn the video's details into a starter article. | YouTube: new video | YouTube: get video → AI: generate text → WordPress: create post | Paid |
| 206 | Drive photo to Instagram | Drop a photo in a folder, approve the caption and post it. | Google Drive: new file | AI: generate text → Approval: wait for approval → Instagram: upload photo | Paid |
| 207 | Quote images from a sheet | Make branded images from a list of quotes. | Google Sheets: new row added | Bannerbear: create image → Google Drive: upload gdrive file | Paid |
| 208 | Topic ideas every Monday | Get ten ideas based on news in your field. | Schedule: every week | HTTP: send request → Xml: convert xml to json → AI: generate text → Gmail: send email | Free |
| 209 | Reddit topic watch | See a short summary of new posts in a community, using its feed. | RSS: new item | AI: generate text → Telegram: send text message | Free |
| 210 | Instagram results each week | Track reach and top posts in a sheet. | Schedule: every week | Instagram: get account insights → Google Sheets: insert row | Paid |
| 211 | Translate new posts | Create a draft in a second language for someone to review. | WordPress: new post | AI: generate text → WordPress: create post | Free |
| 212 | Podcast episode show notes draft | Start show notes from each new episode's feed. | RSS: new item | AI: generate text → Notion: create database item | Free |

## Local & client services (14)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 213 | ★ Appointment reminder by text | Text clients the day before, so fewer people forget. | Google Calendar: event starts in | Twilio: send sms | Paid |
| 214 | Acuity booking: intake form email | Send your intake form as soon as someone books. | Acuity Scheduling: new appointment | Gmail: send email → Google Sheets: insert row | Paid |
| 215 | Acuity cancellation to the team | Tell staff about a free slot, so you can fill it. | Acuity Scheduling: appointment canceled | Slack: send channel message | Paid |
| 216 | Estimate request to Housecall Pro | Create the lead from your website form. | Jotform: new submission | Housecall Pro: create lead → Slack: send channel message | Paid |
| 217 | Job photos to the right folder | Save photos from a form to each job's folder. | Jotform: new submission | Google Drive: create new gdrive folder → Google Drive: upload gdrive file | Free |
| 218 | Thank-you and review request after a visit | Follow up when an appointment ends. | Google Calendar: event ends | Delay: delay for → Gmail: send email | Free |
| 219 | ★ New client folder and welcome email | Set up folders and say hello when a client signs. | PandaDoc: document completed | Google Drive: create new gdrive folder → Google Drive: update permissions → Gmail: send email | Paid |
| 220 | Client intake to first tasks | Turn intake answers into a first task for your team. | Typeform: new submission | Asana: create task → Slack: send channel message | Free |
| 221 | Weekly client update drafts | Draft an update for each client from your task list. | Schedule: every week | Google Sheets: find rows → ClickUp: list workspace tasks → AI: generate text → Gmail: request approval in mail → Gmail: send email | Free |
| 222 | Monthly client report deck | Fill a slide template with each client's numbers. | Schedule: every month | Google Sheets: find rows → Google Slides: generate from template → Gmail: request approval in mail → Gmail: send email | Free |
| 223 | Property inquiry reply | Answer listing questions quickly, and log each one. | Gmail: new labeled email | AI: extract fields → AI: generate text → Gmail: create draft reply → Google Sheets: insert row | Free |
| 224 | Class sign-up confirmation on WhatsApp | Confirm a class spot where your students already chat. | Forms: form submission | WhatsApp: send template message → Google Sheets: insert row | Paid |
| 225 | Table booking request | Collect requests, approve them and confirm by text. | Forms: form submission | Telegram: request approval message → Google Calendar: create google calendar event → Twilio: send sms | Paid |
| 226 | Client approval on designs | Send a design link and record the client's answer. | Google Drive: new file | Approval: wait for approval → Google Sheets: insert row → Slack: send channel message | Free |

## Personal productivity (12)

| # | Use case | What it does | Starts when | Then | Plan |
|---|---|---|---|---|---|
| 227 | ★ Morning brief by email | Get your day, your tasks and your unread email in one note. | Schedule: every day | Google Calendar: get events → Gmail: search mail → AI: generate text → Gmail: send email | Free |
| 228 | Daily inbox summary on Telegram | Read the key points of your inbox on your phone. | Schedule: every day | Gmail: search mail → AI: generate text → Telegram: send text message | Free |
| 229 | Starred email to Todoist | Turn an email label into a to-do. | Gmail: new labeled email | Todoist: create task | Free |
| 230 | Outlook email to Microsoft To Do | Move an email to a folder and get a task. | Microsoft Outlook: new email in folder | Microsoft To Do: create task | Free |
| 231 | Telegram note to Notion | Message your bot an idea and find it in Notion later. | Telegram: new telegram message | AI: classify → Notion: create database item | Free |
| 232 | Telegram expense tracker | Send "lunch 12" and have it logged. | Telegram: new telegram message | AI: extract fields → Google Sheets: insert row → Telegram: send text message | Free |
| 233 | Reading list digest | Get a weekly summary of the sites you follow. | Schedule: every week | HTTP: send request → Xml: convert xml to json → AI: generate text → Gmail: send email | Free |
| 234 | Completed tasks log | Keep a list of what you finished, which helps at review time. | Todoist: task completed | Google Sheets: insert row | Free |
| 235 | Weekly review note | Start each Friday with a note on what got done, from your completed tasks log. | Schedule: every week | Google Sheets: find rows → AI: generate text → Notion: create page | Free |
| 236 | Calendar time log | Log how long your meetings take. | Google Calendar: event ends | Date Helper: difference → Google Sheets: insert row | Free |
| 237 | Old newsletter cleanup | Label newsletters and archive them for later. | Gmail: new email received | AI: classify → only if it matches → Gmail: add label to email → Gmail: archive email | Free |
| 238 | Bill due reminder on your phone | Get a push message a few days before a bill is due. | Schedule: every day | Google Sheets: find rows → only if it matches → Pushover: send notification | Free |
