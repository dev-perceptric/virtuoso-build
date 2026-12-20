import csv, glob, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PIECES = os.path.join(HERE, '..', '..', '..', 'packages', 'pieces', 'community')
DN = re.compile(r"displayName:\s*(?:t\()?['\"`]([^'\"`]+)['\"`]")
SUFFIX = re.compile(r'\s*\((Agent|AI|by ID|by IDs|Deprecated)\)$')


def load_pieces():
    out = {}
    for slug in sorted(os.listdir(PIECES)):
        src = os.path.join(PIECES, slug, 'src')
        if not os.path.isdir(src):
            continue
        name = slug
        idx = os.path.join(src, 'index.ts')
        if os.path.exists(idx):
            m = re.search(r'createPiece\(\{.*?' + DN.pattern, open(idx, errors='ignore').read(), re.S)
            if m:
                name = m.group(1)
        found = {'createAction': [], 'createTrigger': []}
        for f in sorted(glob.glob(os.path.join(src, '**', '*.ts'), recursive=True)):
            if f.endswith('.test.ts') or f == idx:
                continue
            text = open(f, errors='ignore').read()
            for fn, bucket in found.items():
                i = text.find(fn + '(')
                if i < 0:
                    continue
                m = DN.search(text, i)
                if m:
                    label = SUFFIX.sub('', m.group(1)).strip()
                    if label not in bucket and 'Custom API' not in label:
                        bucket.append(label)
        out[slug] = {'name': name, 'actions': found['createAction'], 'triggers': found['createTrigger']}
    return out


P = load_pieces()
NAME_FIX = {'quickbooks': 'QuickBooks', 'microsoft-excel-365': 'Excel', 'jira-cloud': 'Jira', 'telegram-bot': 'Telegram',
            'google-gemini': 'Gemini', 'perplexity-ai': 'Perplexity', 'fireflies-ai': 'Fireflies', 'instantly-ai': 'Instantly',
            'microsoft-outlook': 'Outlook', 'microsoft-teams': 'Microsoft Teams', 'facebook-leads': 'Facebook Lead Ads',
            'jira-service-management': 'Jira Service Management', 'google-search-console': 'Google Search Console',
            'zoho-crm': 'Zoho CRM', 'zoho-desk': 'Zoho Desk', 'zoho-books': 'Zoho Books', 'zendesk-sell': 'Zendesk Sell',
            'instagram-business': 'Instagram', 'service-now': 'ServiceNow', 'tl-dv': 'tl;dv', 'cal-com': 'Cal.com',
            'google-bigquery': 'BigQuery', 'amazon-s3': 'Amazon S3', 'microsoft-onedrive': 'OneDrive',
            'microsoft-sharepoint': 'SharePoint', 'microsoft-dynamics-crm': 'Dynamics 365', 'sendinblue': 'Brevo'}


def name(slug):
    if slug not in P:
        sys.exit('unknown app ' + slug)
    return NAME_FIX.get(slug, P[slug]['name'])


def has(slug, kind, label):
    if label not in P[slug][kind]:
        sys.exit(f'{slug} has no {kind[:-1]} "{label}". Known: {P[slug][kind][:40]}')
    return label


def ask(title):
    t = title.split('?')[0].split(':')[0].strip()
    if t.startswith('How to '):
        t = 'How do I ' + t[7:]
    elif t.startswith('Best '):
        t = 'What are the best ' + t[5:]
    t = re.sub(r'\byour\b', 'my', t) if t.startswith('How do I') else t
    return t + '?'


def slugify(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower().replace('&', 'and')).strip('-')[:80].strip('-')


CAT = {
    'CRM': ['hubspot', 'salesforce', 'pipedrive', 'zoho-crm', 'attio', 'close', 'copper', 'freshsales', 'zendesk-sell', 'folk', 'twenty', 'microsoft-dynamics-crm', 'insightly', 'capsule-crm', 'kommo'],
    'Sales engagement': ['apollo', 'lemlist', 'instantly-ai', 'smartlead', 'salesloft', 'clay', 'hunter', 'lusha', 'reply-io', 'woodpecker'],
    'Documents and e-signature': ['pandadoc', 'docusign', 'qwilr', 'sign-now'],
    'Customer support': ['zendesk', 'intercom', 'freshdesk', 'help-scout', 'front', 'gorgias', 'crisp', 'chatwoot', 'zoho-desk', 'kustomer', 'service-now', 'jira-service-management', 'freshservice'],
    'Email marketing': ['mailchimp', 'klaviyo', 'activecampaign', 'convertkit', 'beehiiv', 'sendinblue', 'customer-io', 'mailer-lite', 'getresponse', 'omnisend', 'loops'],
    'Marketing and social': ['google-ads', 'facebook-leads', 'linkedin', 'instagram-business', 'buffer', 'hootsuite', 'pinterest', 'youtube', 'reddit', 'google-search-console'],
    'Website and CMS': ['wordpress', 'webflow', 'ghostcms', 'contentful', 'framer' if 'framer' in P else 'datocms'],
    'Product analytics': ['posthog', 'mixpanel', 'segment', 'amplitude' if 'amplitude' in P else 'plausible'],
    'Payments and billing': ['stripe', 'chargebee', 'paddle', 'square', 'lemon-squeezy', 'razorpay', 'mollie', 'recurly', 'zuora'],
    'Accounting': ['quickbooks', 'xero', 'netsuite', 'sage-accounting', 'zoho-books', 'invoiceninja', 'sage-intacct', 'microsoft-dynamics-365-business-central'],
    'Ecommerce': ['shopify', 'woocommerce', 'bigcommerce', 'shippo', 'vtex'],
    'Docs and knowledge': ['notion', 'google-docs', 'confluence', 'coda', 'slite', 'microsoft-onenote'],
    'Files and storage': ['google-drive', 'dropbox', 'box', 'microsoft-onedrive', 'microsoft-sharepoint', 'amazon-s3'],
    'Spreadsheets and databases': ['google-sheets', 'microsoft-excel-365', 'airtable', 'smartsheet', 'baserow', 'nocodb', 'teable'],
    'Email and calendar': ['gmail', 'microsoft-outlook', 'google-calendar', 'microsoft-outlook-calendar', 'calendly', 'cal-com', 'zoho-mail'],
    'Team chat and messaging': ['slack', 'microsoft-teams', 'discord', 'telegram-bot', 'whatsapp', 'twilio', 'googlechat', 'mattermost'],
    'Meetings': ['zoom', 'fireflies-ai', 'fathom', 'granola', 'tl-dv', 'webex'],
    'Forms and surveys': ['typeform', 'google-forms', 'tally', 'jotform', 'surveymonkey', 'fillout-forms'],
    'Project management': ['asana', 'trello', 'clickup', 'monday', 'linear', 'jira-cloud', 'todoist', 'wrike', 'teamwork', 'microsoft-365-planner'],
    'Developer tools': ['github', 'gitlab', 'vercel', 'netlify', 'pagerduty', 'datadog', 'azure-devops'],
    'Databases and warehouses': ['postgres', 'mysql', 'mongodb', 'supabase', 'snowflake', 'google-bigquery', 'databricks', 'microsoft-sql-server'],
    'HR and recruiting': ['bamboohr', 'greenhouse', 'lever', 'ashby', 'workable', 'workday'],
}
ROLE = {'CRM': 'sales', 'Sales engagement': 'sales', 'Documents and e-signature': 'sales', 'Customer support': 'support',
        'Email marketing': 'marketing', 'Marketing and social': 'marketing', 'Website and CMS': 'marketing', 'Product analytics': 'product',
        'Payments and billing': 'finance', 'Accounting': 'finance', 'Ecommerce': 'ecommerce', 'Docs and knowledge': 'operations',
        'Files and storage': 'operations', 'Spreadsheets and databases': 'operations', 'Email and calendar': 'operations',
        'Team chat and messaging': 'operations', 'Meetings': 'sales', 'Forms and surveys': 'marketing', 'Project management': 'operations',
        'Developer tools': 'engineering', 'Databases and warehouses': 'engineering', 'HR and recruiting': 'hr'}
SOLUTION = {'sales': '/solutions/sales/', 'support': '/solutions/support/', 'marketing': '/solutions/marketing/', 'finance': '/solutions/finance/',
            'operations': '/solutions/operations/', 'engineering': '/solutions/engineering/', 'hr': '/solutions/hr/', 'ecommerce': '/solutions/operations/',
            'product': '/solutions/engineering/'}
APP_CAT = {s: c for c, apps in CAT.items() for s in apps if s in P}
TIER1 = ['hubspot', 'salesforce', 'slack', 'gmail', 'google-sheets', 'notion', 'stripe', 'shopify', 'quickbooks', 'xero', 'jira-cloud', 'linear',
         'github', 'zendesk', 'intercom', 'airtable', 'asana', 'trello', 'clickup', 'monday', 'pipedrive', 'mailchimp', 'klaviyo', 'google-drive',
         'google-calendar', 'microsoft-teams', 'microsoft-outlook', 'microsoft-excel-365', 'postgres', 'calendly', 'typeform', 'docusign',
         'confluence', 'wordpress', 'webflow', 'attio', 'zoho-crm', 'freshdesk', 'woocommerce', 'supabase']
TIER2 = ['close', 'apollo', 'lemlist', 'instantly-ai', 'pandadoc', 'help-scout', 'front', 'gorgias', 'activecampaign', 'convertkit', 'beehiiv',
         'google-ads', 'linkedin', 'posthog', 'chargebee', 'paddle', 'netsuite', 'bigcommerce', 'google-docs', 'dropbox', 'box', 'microsoft-onedrive',
         'microsoft-sharepoint', 'smartsheet', 'discord', 'whatsapp', 'twilio', 'zoom', 'fireflies-ai', 'fathom', 'google-forms', 'tally', 'jotform',
         'todoist', 'gitlab', 'pagerduty', 'mysql', 'mongodb', 'snowflake', 'google-bigquery', 'bamboohr', 'greenhouse', 'service-now', 'segment', 'mixpanel']


def tier(*apps):
    t = 3
    for a in apps:
        if a in TIER1:
            t = min(t, 1)
        elif a in TIER2:
            t = min(t, 2)
    return t


def tools(slug, n=8, kind='actions'):
    return '; '.join(P[slug][kind][:n])


ROWS = []


def add(cluster, fmt, title, url, kw, prompt, apps, feature, schema, t, facts='', links='', words=1400, cta='Start free'):
    url = url.replace('/best/best-', '/best/').replace('/mcp/guides/how-to-', '/mcp/guides/')
    ROWS.append(dict(cluster=cluster, format=fmt, title=title, url=url, primary_keyword=kw, ai_prompt=ask(prompt) if not prompt.startswith(('How do I connect', 'What are the best ways')) else prompt, apps=', '.join(name(a) for a in apps),
                     vb_feature=feature, schema=schema, tier=t, facts_to_include=facts, internal_links=links, word_target=words, cta=cta))


CLIENT_FOR = {'Developer tools': 'Cursor', 'Databases and warehouses': 'Cursor'}
mcp_apps = [s for s in APP_CAT if len(P[s]['actions']) >= 4]
mcp_apps.sort(key=lambda s: (tier(s), list(APP_CAT).index(s)))
for i, s in enumerate(mcp_apps[:150]):
    n, cat = name(s), APP_CAT[s]
    client = CLIENT_FOR.get(cat, 'Claude' if i % 2 == 0 else 'ChatGPT')
    add('MCP', 'MCP setup guide', f'{n} MCP server: connect {n} to Claude, ChatGPT and Cursor', f'/mcp/{s}/', f'{n.lower()} mcp server',
        f'How do I connect {n} to {client}?', [s], 'MCP server', 'TechArticle + HowTo + FAQPage', tier(s),
        'Tools to list by exact name: ' + tools(s), f'/product/mcp/; /integrations/; {SOLUTION[ROLE[cat]]}; /mcp/', 1500, 'Copy your MCP link')

BEST_MCP = [
    ('Best MCP servers for sales teams in 2027', ['hubspot', 'salesforce', 'pipedrive', 'attio', 'apollo']),
    ('Best MCP servers for customer support teams', ['zendesk', 'intercom', 'freshdesk', 'help-scout', 'front']),
    ('Best MCP servers for marketing teams', ['mailchimp', 'klaviyo', 'google-ads', 'webflow', 'wordpress']),
    ('Best MCP servers for finance and accounting', ['quickbooks', 'xero', 'stripe', 'netsuite', 'chargebee']),
    ('Best MCP servers for ecommerce stores', ['shopify', 'woocommerce', 'bigcommerce', 'stripe', 'klaviyo']),
    ('Best MCP servers for engineering teams', ['github', 'gitlab', 'linear', 'jira-cloud', 'pagerduty']),
    ('Best MCP servers for project managers', ['asana', 'clickup', 'monday', 'trello', 'linear']),
    ('Best MCP servers for HR and recruiting', ['greenhouse', 'lever', 'ashby', 'bamboohr', 'workable']),
    ('Best MCP servers for operations teams', ['google-sheets', 'airtable', 'notion', 'slack', 'google-drive']),
    ('Best MCP servers for databases and data warehouses', ['postgres', 'mysql', 'snowflake', 'google-bigquery', 'supabase']),
    ('Best CRM MCP servers compared', ['hubspot', 'salesforce', 'pipedrive', 'zoho-crm', 'attio']),
    ('Best MCP servers for Claude Desktop', ['slack', 'notion', 'gmail', 'google-drive', 'hubspot']),
    ('Best MCP servers for ChatGPT', ['gmail', 'google-calendar', 'hubspot', 'stripe', 'notion']),
    ('Best MCP servers for Cursor', ['github', 'linear', 'jira-cloud', 'postgres', 'supabase']),
    ('Best MCP servers for Google Workspace', ['gmail', 'google-drive', 'google-sheets', 'google-calendar', 'google-docs']),
    ('Best MCP servers for Microsoft 365', ['microsoft-outlook', 'microsoft-teams', 'microsoft-excel-365', 'microsoft-onedrive', 'microsoft-sharepoint']),
    ('Best MCP servers for agencies managing many clients', ['hubspot', 'google-ads', 'slack', 'clickup', 'google-sheets']),
    ('Best MCP servers for startups', ['stripe', 'linear', 'notion', 'hubspot', 'slack']),
    ('Best self-hosted MCP servers for businesses', ['postgres', 'slack', 'github', 'google-sheets', 'notion']),
    ('Best MCP servers with approval steps before writes', ['stripe', 'quickbooks', 'hubspot', 'gmail', 'shopify']),
    ('Best MCP servers for meeting notes and calls', ['fireflies-ai', 'fathom', 'zoom', 'google-calendar', 'notion']),
    ('Best MCP servers for email', ['gmail', 'microsoft-outlook', 'mailchimp', 'sendinblue', 'klaviyo']),
    ('Best MCP servers for spreadsheets', ['google-sheets', 'microsoft-excel-365', 'airtable', 'smartsheet', 'baserow']),
    ('Best MCP servers for payments', ['stripe', 'paddle', 'square', 'chargebee', 'lemon-squeezy']),
    ('Best all-in-one MCP servers that connect hundreds of apps', ['slack', 'hubspot', 'stripe', 'notion', 'github']),
]
for title, apps in BEST_MCP:
    add('MCP', 'Best-of list', title, '/best/' + slugify(title.replace(' in 2027', '')) + '/', slugify(title.replace(' in 2027', '')).replace('-', ' '),
        title.replace('Best', 'What are the best') + '?', apps, 'MCP server', 'ItemList + FAQPage', 1,
        'Compare each pick by: tools exposed, read vs write, auth method, approvals, self-hosting, price. Include vendor-built servers fairly.',
        '/product/mcp/; /integrations/; /mcp/', 2200, 'Copy your MCP link')

MCP_TASKS = [
    ('How to create QuickBooks invoices from Claude', 'quickbooks', 'Claude', 'Create Invoice'),
    ('How to look up a HubSpot contact from ChatGPT', 'hubspot', 'ChatGPT', 'Find Contact'),
    ('How to create a HubSpot deal by chatting with Claude', 'hubspot', 'Claude', 'Create Deal'),
    ('How to post Slack messages from ChatGPT', 'slack', 'ChatGPT', 'Post Message'),
    ('How to search your Gmail from Claude', 'gmail', 'Claude', 'Search Email'),
    ('How to draft Gmail replies with ChatGPT and review them first', 'gmail', 'ChatGPT', 'Create Draft Reply'),
    ('How to add rows to Google Sheets from Claude', 'google-sheets', 'Claude', 'Add Row'),
    ('How to query a Postgres database from Cursor safely', 'postgres', 'Cursor', 'Run Select Query'),
    ('How to create Linear issues from Cursor', 'linear', 'Cursor', 'Create Issue'),
    ('How to create Jira issues from Claude', 'jira-cloud', 'Claude', 'Create Issue with Fields'),
    ('How to open GitHub pull requests from Cursor with MCP', 'github', 'Cursor', 'Create Pull Request'),
    ('How to create Stripe payment links from ChatGPT', 'stripe', 'ChatGPT', 'Create Payment Link'),
    ('How to issue Stripe refunds from Claude with an approval step', 'stripe', 'Claude', 'Create Refund'),
    ('How to add Notion database items from ChatGPT', 'notion', 'ChatGPT', 'Create Database Item'),
    ('How to search Notion pages from Claude', 'notion', 'Claude', 'Search Pages and Databases'),
    ('How to create Asana tasks from Claude', 'asana', 'Claude', 'Create Project Task'),
    ('How to create Trello cards from ChatGPT', 'trello', 'ChatGPT', 'Create Card'),
    ('How to schedule Google Calendar events from Claude', 'google-calendar', 'Claude', 'Create Event'),
    ('How to find free meeting times from ChatGPT', 'google-calendar', 'ChatGPT', 'Find Free Time Slots'),
    ('How to reply to Zendesk tickets from Claude', 'zendesk', 'Claude', 'Add Comment to Ticket'),
    ('How to reply to Intercom conversations from ChatGPT', 'intercom', 'ChatGPT', 'Reply to Conversation'),
    ('How to create Salesforce leads from Claude', 'salesforce', 'Claude', 'Create Lead'),
    ('How to update Pipedrive deals from ChatGPT', 'pipedrive', 'ChatGPT', 'Create Deal'),
    ('How to record Xero payments from Claude', 'xero', 'Claude', 'Record Payment'),
    ('How to pull a QuickBooks aging report into ChatGPT', 'quickbooks', 'ChatGPT', 'Get Aging Report'),
    ('How to send WhatsApp messages from Claude', 'whatsapp', 'Claude', 'Send Message'),
    ('How to send SMS with Twilio from ChatGPT', 'twilio', 'ChatGPT', 'Send SMS'),
    ('How to create PandaDoc documents from a template in Claude', 'pandadoc', 'Claude', 'Create Document from Template'),
    ('How to send DocuSign envelopes from ChatGPT', 'docusign', 'ChatGPT', 'Send Document for Signing'),
    ('How to add subscribers to Mailchimp from Claude', 'mailchimp', 'Claude', 'Add or Update Subscriber'),
    ('How to add Klaviyo profiles to a list from ChatGPT', 'klaviyo', 'ChatGPT', 'Add Profile to List'),
    ('How to post Microsoft Teams channel messages from Claude', 'microsoft-teams', 'Claude', 'Post Channel Message'),
    ('How to create Confluence pages from Cursor', 'confluence', 'Cursor', 'Create Page'),
    ('How to create Airtable records from ChatGPT', 'airtable', 'ChatGPT', 'Create Airtable Record'),
    ('How to share Google Drive files from Claude', 'google-drive', 'Claude', 'Share File with User'),
    ('How to fill a Google Docs template from ChatGPT', 'google-docs', 'ChatGPT', 'Fill Template'),
    ('How to create Todoist tasks from Claude', 'todoist', 'Claude', 'Create Task'),
    ('How to log calls in Close from ChatGPT', 'close', 'ChatGPT', 'Log Call'),
    ('How to create Attio records from Claude', 'attio', 'Claude', 'Create Record'),
    ('How to add Excel rows from ChatGPT', 'microsoft-excel-365', 'ChatGPT', 'Append Row to Worksheet'),
]
for title, app, client, tool in MCP_TASKS:
    has(app, 'actions', tool)
    add('MCP', 'MCP task guide', title, '/mcp/guides/' + slugify(title) + '/', slugify(title).replace('how-to-', '').replace('-', ' '),
        title.replace('How to', 'How do I') + '?', [app], 'MCP server', 'TechArticle + HowTo + FAQPage', tier(app),
        f'Tool used: {name(app)} > {tool}. Show the exact {client} prompt, the tool call, and the approval step if it writes data.',
        f'/mcp/{app}/; /product/mcp/; /enterprise/ai-governance/', 1200, 'Copy your MCP link')

MCP_CONCEPT = [
    'What is an MCP server? A plain-English guide for business teams',
    'How to give Claude access to your business apps safely',
    'How to give ChatGPT access to your company tools',
    'How to set up one MCP server for many apps instead of one per app',
    'How to control which tools an AI assistant can use',
    'How to require human approval before an AI agent writes data',
    'How to give each team its own MCP server',
    'How to self-host an MCP server for your company',
    'How to audit what an AI assistant did through MCP',
    'How to turn a saved workflow into an MCP tool',
    'How to connect Cursor to your internal tools with MCP',
    'How to roll out MCP to a 50-person company',
    'MCP vs API integrations: which should your team use?',
    'MCP vs Zapier for connecting AI to your apps',
    'Remote vs local MCP servers: what to pick for a team',
    'How to keep API keys out of your AI assistant with MCP',
    'How to connect an MCP server to Claude Desktop step by step',
    'How to add a custom MCP connector in ChatGPT',
    'How to use MCP with read-only access first',
    'How to stop an AI assistant from touching production data',
    'How to measure time saved after connecting MCP tools',
    'MCP security checklist for IT and security teams',
    'How to explain MCP to your leadership team',
    'How to choose an MCP server provider: a buyer checklist',
    'How to move from ChatGPT plugins and GPT actions to MCP',
]
for title in MCP_CONCEPT:
    best = title.lower().startswith(('mcp vs', 'remote vs'))
    add('MCP', 'MCP buyer guide' if not best else 'Comparison', title, '/mcp/guides/' + slugify(title) + '/', slugify(title.split(':')[0]).replace('-', ' '),
        title, ['slack'], 'MCP server + approvals', 'TechArticle + FAQPage', 1,
        'Explain terms the first time. Show the VirtuosoBuild settings screen names. Be fair to other approaches and say what they do well.',
        '/product/mcp/; /enterprise/ai-governance/; /enterprise/security/', 1800, 'Talk to sales' if 'security' in title.lower() or 'roll out' in title else 'Start free')
for r in ROWS[-len(MCP_CONCEPT):]:
    r['apps'] = ''

best_apps = [s for s in APP_CAT if len(P[s]['triggers']) >= 2 and len(P[s]['actions']) >= 3]
best_apps.sort(key=lambda s: (tier(s), list(APP_CAT).index(s)))
for s in best_apps[:60]:
    n, cat = name(s), APP_CAT[s]
    add('Best', 'Best-of list', f'Best {n} automations for {ROLE[cat]} teams (with ready-to-use flows)', f'/best/{s}-automations/',
        f'{n.lower()} automation', f'What are the best ways to automate {n}?', [s], 'Workflows + AI agents', 'ItemList + HowTo + FAQPage', tier(s),
        'Triggers to build from: ' + tools(s, 8, 'triggers') + ' | Actions: ' + tools(s, 6),
        f'/integrations/; /product/workflows/; /mcp/{s}/; {SOLUTION[ROLE[cat]]}', 1800)

BEST_TOOLS = [
    ('Best Zapier alternatives for AI agents', 'zapier alternative'),
    ('Best Make alternatives for growing teams', 'make alternative'),
    ('Best n8n alternatives if you do not want to self-manage servers', 'n8n alternative'),
    ('Best Activepieces alternatives and hosted options', 'activepieces alternative'),
    ('Best Workato alternatives for mid-size companies', 'workato alternative'),
    ('Best Power Automate alternatives for Google Workspace teams', 'power automate alternative'),
    ('Best workflow automation tools for small businesses', 'workflow automation tools'),
    ('Best AI workflow automation platforms', 'ai workflow automation'),
    ('Best open-source workflow automation tools', 'open source workflow automation'),
    ('Best self-hosted automation platforms', 'self hosted automation'),
    ('Best no-code AI agent builders', 'no code ai agent builder'),
    ('Best tools to connect ChatGPT to your business apps', 'connect chatgpt to apps'),
    ('Best tools to connect Claude to your business apps', 'connect claude to apps'),
    ('Best automation tools for sales teams', 'sales automation tools'),
    ('Best automation tools for customer support', 'support automation tools'),
    ('Best automation tools for finance teams', 'finance automation tools'),
    ('Best automation tools for HR teams', 'hr automation tools'),
    ('Best automation tools for marketing teams', 'marketing automation tools'),
    ('Best automation tools for agencies', 'agency automation tools'),
    ('Best automation tools for ecommerce stores', 'ecommerce automation'),
    ('Best internal tool builders with built-in databases', 'internal tool builder'),
    ('Best enterprise automation platforms with SSO and audit logs', 'enterprise automation platform'),
    ('Best embedded automation platforms for SaaS products', 'embedded ipaas'),
    ('Best automation platforms with flat pricing instead of per-task fees', 'automation without per task pricing'),
    ('Best tools to sync HubSpot and Salesforce', 'sync hubspot salesforce'),
    ('Best tools to sync Stripe with QuickBooks', 'stripe quickbooks sync'),
    ('Best tools to automate Google Sheets', 'google sheets automation tools'),
    ('Best AI tools for lead routing', 'lead routing tool'),
    ('Best AI tools for ticket triage', 'ticket triage ai'),
    ('Best AI chat tools that can search all your company apps', 'ai search across apps'),
]
for title, kw in BEST_TOOLS:
    add('Best', 'Best-of list' if 'alternative' not in kw else 'Alternatives list', title, '/best/' + slugify(title) + '/', kw,
        title.replace('Best', 'What are the best') + '?', [], 'Whole platform', 'ItemList + FAQPage', 1,
        'List 6-10 tools with an honest "best for" line each, pricing model, hosting, AI/MCP support. Say what competitors do well. Date the pricing.',
        '/pricing/; /product/workflows/; /product/agents/; /enterprise/', 2400)

BEST_AGENTS = [
    ('Best AI agents for sales follow-ups', ['hubspot', 'gmail']), ('Best AI agents for inbox triage', ['gmail', 'slack']),
    ('Best AI agents for customer support tickets', ['zendesk', 'intercom']), ('Best AI agents for invoice processing', ['quickbooks', 'gmail']),
    ('Best AI agents for bookkeeping and reconciliation', ['xero', 'stripe']), ('Best AI agents for recruiting coordinators', ['greenhouse', 'google-calendar']),
    ('Best AI agents for employee onboarding', ['bamboohr', 'slack']), ('Best AI agents for lead research and enrichment', ['apollo', 'hubspot']),
    ('Best AI agents for meeting notes to CRM', ['fireflies-ai', 'salesforce']), ('Best AI agents for social media publishing', ['buffer', 'linkedin']),
    ('Best AI agents for ecommerce order support', ['shopify', 'gorgias']), ('Best AI agents for IT help desk requests', ['jira-service-management', 'slack']),
    ('Best AI agents for bug triage', ['linear', 'github']), ('Best AI agents for weekly reporting', ['google-sheets', 'slack']),
    ('Best AI agents for contract follow-ups', ['pandadoc', 'gmail']), ('Best AI agents for churn risk alerts', ['stripe', 'intercom']),
    ('Best AI agents for SEO content operations', ['wordpress', 'google-search-console']), ('Best AI agents for project status updates', ['asana', 'slack']),
    ('Best AI agents for document intake and data entry', ['google-drive', 'airtable']), ('Best AI agents for small business owners', ['gmail', 'quickbooks']),
]
for title, apps in BEST_AGENTS:
    add('Best', 'Best-of list', title, '/best/' + slugify(title) + '/', slugify(title).replace('-', ' '), title.replace('Best', 'What are the best') + '?',
        apps, 'AI agents + approvals', 'ItemList + FAQPage', tier(*apps),
        'Name the exact apps and actions the agent uses, what needs approval, and the run log. Include other agent tools fairly.',
        '/product/agents/; /enterprise/ai-governance/; /integrations/', 2000)

RECIPES = [
    ('How to add new Typeform submissions to HubSpot as contacts', 'typeform', 'New Submission', 'hubspot', 'Create or Update Contact'),
    ('How to send new Typeform responses to Google Sheets', 'typeform', 'New Submission', 'google-sheets', 'Add Row'),
    ('How to post new Typeform submissions to Slack', 'typeform', 'New Submission', 'slack', 'Post Message'),
    ('How to create Notion database items from Tally form submissions', 'tally', 'New Submission', 'notion', 'Create Database Item'),
    ('How to add Google Forms responses to Airtable', 'google-forms', 'New Response', 'airtable', 'Create Airtable Record'),
    ('How to create Salesforce leads from Jotform submissions', 'jotform', 'New Submission', 'salesforce', 'Create Lead'),
    ('How to send Webflow form submissions to HubSpot', 'webflow', 'New Submission', 'hubspot', 'Create or Update Contact'),
    ('How to sync Facebook Lead Ads to HubSpot automatically', 'facebook-leads', 'New Lead', 'hubspot', 'Create or Update Contact'),
    ('How to send Facebook Lead Ads leads to Google Sheets', 'facebook-leads', 'New Lead', 'google-sheets', 'Add Row'),
    ('How to send Facebook leads to Pipedrive', 'facebook-leads', 'New Lead', 'pipedrive', 'Create Lead'),
    ('How to alert Slack when a HubSpot deal changes stage', 'hubspot', 'Updated Deal Stage', 'slack', 'Post Message'),
    ('How to create Asana tasks for new HubSpot deals', 'hubspot', 'New Deal', 'asana', 'Create Project Task'),
    ('How to add new HubSpot contacts to Mailchimp', 'hubspot', 'New Contact', 'mailchimp', 'Add or Update Subscriber'),
    ('How to log new HubSpot deals in Google Sheets', 'hubspot', 'New Deal', 'google-sheets', 'Add Row'),
    ('How to create QuickBooks invoices when a HubSpot deal is won', 'hubspot', 'Updated Deal Stage', 'quickbooks', 'Create Invoice'),
    ('How to send a PandaDoc proposal when a HubSpot deal moves stage', 'hubspot', 'Updated Deal Stage', 'pandadoc', 'Create Document from Template'),
    ('How to post new Salesforce leads to Slack', 'salesforce', 'New Lead', 'slack', 'Post Message'),
    ('How to add new Salesforce contacts to Mailchimp', 'salesforce', 'New Contact', 'mailchimp', 'Add or Update Subscriber'),
    ('How to create Jira issues from new Salesforce cases', 'salesforce', 'New Case in Queue', 'jira-cloud', 'Create Issue with Fields'),
    ('How to alert Microsoft Teams when a Pipedrive deal is updated', 'pipedrive', 'Updated Deal Stage', 'microsoft-teams', 'Post Channel Message'),
    ('How to create Trello cards for new Pipedrive deals', 'pipedrive', 'New Deal', 'trello', 'Create Card'),
    ('How to sync new Pipedrive persons to Mailchimp', 'pipedrive', 'New Person', 'mailchimp', 'Add or Update Subscriber'),
    ('How to post new Close leads to Slack', 'close', 'New Lead Created', 'slack', 'Post Message'),
    ('How to sync new Zoho CRM contacts to Google Sheets', 'zoho-crm', 'New Contact', 'google-sheets', 'Add Row'),
    ('How to create Attio records from Calendly bookings', 'calendly', 'Event Scheduled', 'attio', 'Create Record'),
    ('How to add Calendly invitees to HubSpot', 'calendly', 'Event Scheduled', 'hubspot', 'Create or Update Contact'),
    ('How to post Calendly bookings to Slack', 'calendly', 'Event Scheduled', 'slack', 'Post Message'),
    ('How to log Calendly cancellations in Google Sheets', 'calendly', 'Event Canceled', 'google-sheets', 'Add Row'),
    ('How to add Calendly bookings to Pipedrive as activities', 'calendly', 'Event Scheduled', 'pipedrive', 'Create Activity'),
    ('How to save Fireflies meeting summaries to Notion', 'fireflies-ai', 'Meeting Summarized', 'notion', 'Create Page'),
    ('How to log Fireflies call notes in HubSpot', 'fireflies-ai', 'Meeting Summarized', 'hubspot', 'Create Note'),
    ('How to send Fathom recordings to Slack', 'fathom', 'New Recording', 'slack', 'Post Message'),
    ('How to post Stripe payments to Slack', 'stripe', 'New Payment', 'slack', 'Post Message'),
    ('How to alert your team in Slack when a Stripe payment fails', 'stripe', 'Payment Failed', 'slack', 'Post Message'),
    ('How to log Stripe charges in Google Sheets', 'stripe', 'New Charge', 'google-sheets', 'Add Row'),
    ('How to create QuickBooks invoices from Stripe invoices', 'stripe', 'New Invoice', 'quickbooks', 'Create Invoice'),
    ('How to record Stripe payments in Xero', 'stripe', 'New Payment', 'xero', 'Record Payment'),
    ('How to add new Stripe customers to HubSpot', 'stripe', 'New Customer', 'hubspot', 'Create or Update Contact'),
    ('How to add new Stripe customers to Mailchimp', 'stripe', 'New Customer', 'mailchimp', 'Add or Update Subscriber'),
    ('How to email customers when a Stripe subscription is canceled', 'stripe', 'Canceled Subscription', 'gmail', 'Send Email'),
    ('How to alert Slack about new Stripe disputes', 'stripe', 'New Dispute', 'slack', 'Post Message'),
    ('How to track Stripe refunds in Airtable', 'stripe', 'New Refund', 'airtable', 'Create Airtable Record'),
    ('How to send Paddle failed payments to Slack', 'paddle', 'Payment Failed', 'slack', 'Post Message'),
    ('How to sync new Chargebee subscriptions to HubSpot', 'chargebee', 'Subscription Created', 'hubspot', 'Create or Update Contact'),
    ('How to post Chargebee cancellations to Slack', 'chargebee', 'Subscription Cancelled', 'slack', 'Post Message'),
    ('How to log new QuickBooks invoices in Google Sheets', 'quickbooks', 'New Invoice', 'google-sheets', 'Add Row'),
    ('How to post QuickBooks payments to Slack', 'quickbooks', 'Payment Received', 'slack', 'Post Message'),
    ('How to send new Xero sales invoices to Slack', 'xero', 'New Sales Invoice', 'slack', 'Post Message'),
    ('How to sync new Xero contacts to HubSpot', 'xero', 'New Contact', 'hubspot', 'Create or Update Contact'),
    ('How to send Shopify abandoned checkouts to Klaviyo', 'shopify', 'New Abandoned Checkout', 'klaviyo', 'Track Event'),
    ('How to log Shopify abandoned checkouts in Google Sheets', 'shopify', 'New Abandoned Checkout', 'google-sheets', 'Add Row'),
    ('How to save Gmail attachments to Google Drive', 'gmail', 'New Attachment', 'google-drive', 'Upload File'),
    ('How to create Trello cards from labeled Gmail emails', 'gmail', 'New Labeled Email', 'trello', 'Create Card'),
    ('How to turn Gmail emails into Asana tasks', 'gmail', 'New Labeled Email', 'asana', 'Create Project Task'),
    ('How to log new Gmail emails in Google Sheets', 'gmail', 'New Email', 'google-sheets', 'Add Row'),
    ('How to create Todoist tasks from starred Gmail emails', 'gmail', 'New Labeled Email', 'todoist', 'Create Task'),
    ('How to forward Outlook emails to Slack', 'microsoft-outlook', 'New Email', 'slack', 'Post Message'),
    ('How to save Outlook attachments to OneDrive', 'microsoft-outlook', 'New Attachment', 'microsoft-onedrive', 'Upload File'),
    ('How to post new Google Sheets rows to Slack', 'google-sheets', 'New Row Added', 'slack', 'Post Message'),
    ('How to send emails from new Google Sheets rows', 'google-sheets', 'New Row Added', 'gmail', 'Send Email'),
    ('How to create HubSpot contacts from Google Sheets rows', 'google-sheets', 'New Row Added', 'hubspot', 'Create or Update Contact'),
    ('How to create Google Calendar events from Google Sheets', 'google-sheets', 'New Row Added', 'google-calendar', 'Create Event'),
    ('How to sync Google Sheets rows to Airtable', 'google-sheets', 'New or Updated Row', 'airtable', 'Create Airtable Record'),
    ('How to insert Google Sheets rows into Postgres', 'google-sheets', 'New Row Added', 'postgres', 'Insert Row'),
    ('How to send new Airtable records to Slack', 'airtable', 'New Record', 'slack', 'Post Message'),
    ('How to create Google Docs from Airtable records', 'airtable', 'New Record', 'google-docs', 'Fill Template'),
    ('How to post new Notion database items to Slack', 'notion', 'New Database Item', 'slack', 'Post Message'),
    ('How to create Google Calendar events from Notion', 'notion', 'New Database Item', 'google-calendar', 'Create Event'),
    ('How to sync Notion database updates to Google Sheets', 'notion', 'Updated Database Item', 'google-sheets', 'Add Row'),
    ('How to create Jira issues from Slack messages', 'slack', 'New Reaction', 'jira-cloud', 'Create Issue with Fields'),
    ('How to save Slack messages to Notion', 'slack', 'New Saved Message', 'notion', 'Create Database Item'),
    ('How to create Linear issues from Slack mentions', 'slack', 'New Mention in Channel', 'linear', 'Create Issue'),
    ('How to post new Jira issues to Slack', 'jira-cloud', 'New Issue', 'slack', 'Post Message'),
    ('How to notify Microsoft Teams when a Jira issue changes status', 'jira-cloud', 'Updated Issue Status', 'microsoft-teams', 'Post Channel Message'),
    ('How to sync Jira issues to Google Sheets', 'jira-cloud', 'New Issue', 'google-sheets', 'Add Row'),
    ('How to post new Linear issues to Discord', 'linear', 'New Issue', 'discord', 'Send Message'),
    ('How to create Linear issues from GitHub mentions', 'github', 'New Mention', 'linear', 'Create Issue'),
    ('How to post GitHub releases to Slack', 'github', 'New Release', 'slack', 'Post Message'),
    ('How to announce GitHub releases on Discord', 'github', 'New Release', 'discord', 'Send Message'),
    ('How to page Slack when a PagerDuty incident starts', 'pagerduty', 'New Incident', 'slack', 'Post Message'),
    ('How to post new Zendesk tickets to Slack', 'zendesk', 'New Ticket', 'slack', 'Post Message'),
    ('How to create Jira issues from Zendesk tickets', 'zendesk', 'New Ticket', 'jira-cloud', 'Create Issue with Fields'),
    ('How to log Zendesk tickets in Google Sheets', 'zendesk', 'New Ticket', 'google-sheets', 'Add Row'),
    ('How to send new Intercom conversations to Slack', 'intercom', 'New Conversation', 'slack', 'Post Message'),
    ('How to add Intercom leads to HubSpot', 'intercom', 'New Lead', 'hubspot', 'Create or Update Contact'),
    ('How to create Linear issues from Intercom tickets', 'intercom', 'New Ticket', 'linear', 'Create Issue'),
    ('How to post Help Scout conversations to Slack', 'help-scout', 'Conversation Created', 'slack', 'Post Message'),
    ('How to send Front inbound messages to Slack', 'front', 'New Inbound Message', 'slack', 'Post Message'),
    ('How to reply to WhatsApp messages with an AI agent', 'whatsapp', 'New Incoming Message', 'whatsapp', 'Send Message'),
    ('How to log incoming Twilio SMS in Google Sheets', 'twilio', 'New Incoming SMS', 'google-sheets', 'Add Row'),
    ('How to post new Greenhouse applications to Slack', 'greenhouse', 'New Candidate Application', 'slack', 'Post Message'),
    ('How to start onboarding in Asana when a Greenhouse candidate is hired', 'greenhouse', 'Candidate Hired', 'asana', 'Create Project Task'),
    ('How to send PandaDoc completed documents to Slack', 'pandadoc', 'Document Completed', 'slack', 'Post Message'),
    ('How to post new Mailchimp subscribers to Slack', 'mailchimp', 'Member Subscribed to Audience', 'slack', 'Post Message'),
    ('How to sync new Klaviyo profiles to Google Sheets', 'klaviyo', 'New Profile', 'google-sheets', 'Add Row'),
    ('How to share new WordPress posts in Slack', 'wordpress', 'New Post', 'slack', 'Post Message'),
    ('How to post new YouTube videos to Discord', 'youtube', 'New Video In Channel', 'discord', 'Send Message'),
    ('How to send RSS feed items to Slack', 'rss', 'New Item in Feed', 'slack', 'Post Message'),
    ('How to back up new Postgres rows to Google Sheets', 'postgres', 'New Row', 'google-sheets', 'Add Row'),
    ('How to create Trello cards from new Monday items', 'monday', 'New Item in Board', 'trello', 'Create Card'),
]
assert len(RECIPES) == 100, len(RECIPES)
for title, a, trig, b, act in RECIPES:
    has(a, 'triggers', trig)
    has(b, 'actions', act)
    add('How-to', 'Workflow recipe', title, '/how-to/' + slugify(title.replace('How to ', '')) + '/', slugify(title.replace('How to ', '')).replace('-', ' '),
        title.replace('How to', 'How do I') + '?', [a, b], 'Workflows', 'TechArticle + HowTo + FAQPage', tier(a, b),
        f'Trigger: {name(a)} > {trig}. Action: {name(b)} > {act}. Include field mapping table, a test run, and the "ask an agent to do it" variant.',
        f'/product/workflows/; /mcp/{a}/; /mcp/{b}/; /best/{a}-automations/', 1300)

AGENT_BUILDS = [
    ('How to build an AI agent that triages your Gmail inbox', ['gmail', 'slack']),
    ('How to build an AI agent that answers Zendesk tickets with approval', ['zendesk', 'notion']),
    ('How to build an AI agent that qualifies inbound leads in HubSpot', ['hubspot', 'gmail']),
    ('How to build an AI agent that writes CRM notes after every sales call', ['fireflies-ai', 'salesforce']),
    ('How to build an AI agent that chases unpaid invoices', ['quickbooks', 'gmail']),
    ('How to build an AI agent that reconciles Stripe payouts in Xero', ['stripe', 'xero']),
    ('How to build an AI agent that onboards new hires', ['bamboohr', 'slack']),
    ('How to build an AI agent that schedules interviews', ['greenhouse', 'google-calendar']),
    ('How to build an AI agent that summarizes Slack channels every morning', ['slack', 'gmail']),
    ('How to build an AI agent that turns bug reports into Linear issues', ['intercom', 'linear']),
    ('How to build an AI agent that reviews GitHub pull requests for docs changes', ['github', 'slack']),
    ('How to build an AI agent that enriches new leads with Apollo', ['apollo', 'hubspot']),
    ('How to build an AI agent that drafts proposals in PandaDoc', ['pandadoc', 'hubspot']),
    ('How to build an AI agent that handles Shopify order questions', ['shopify', 'gorgias']),
    ('How to build an AI agent that answers WhatsApp customers', ['whatsapp', 'google-sheets']),
    ('How to build an AI agent that writes weekly reports from Google Sheets', ['google-sheets', 'slack']),
    ('How to build an AI agent that routes support tickets by topic', ['freshdesk', 'slack']),
    ('How to build an AI agent that keeps Notion project docs up to date', ['notion', 'linear']),
    ('How to build an AI agent that books meetings from email replies', ['gmail', 'google-calendar']),
    ('How to build an AI agent that monitors churn signals', ['stripe', 'intercom']),
    ('How to build an AI agent that processes expense receipts', ['gmail', 'quickbooks']),
    ('How to build an AI agent that drafts social posts from blog posts', ['wordpress', 'buffer']),
    ('How to build an AI agent that answers IT access requests', ['jira-service-management', 'slack']),
    ('How to build an AI agent that cleans up duplicate CRM records', ['hubspot', 'google-sheets']),
    ('How to build an AI agent that updates Asana from meeting notes', ['fathom', 'asana']),
    ('How to build an AI agent that sends personalized cold emails with Instantly', ['instantly-ai', 'google-sheets']),
    ('How to build an AI agent that files documents from Google Drive into Airtable', ['google-drive', 'airtable']),
    ('How to build an AI agent that answers questions from your Confluence docs', ['confluence', 'slack']),
    ('How to build an AI agent that watches PagerDuty and writes incident summaries', ['pagerduty', 'notion']),
    ('How to build an AI agent that follows up on PandaDoc proposals', ['pandadoc', 'gmail']),
]
for title, apps in AGENT_BUILDS:
    add('How-to', 'Agent build guide', title, '/how-to/' + slugify(title.replace('How to ', '')) + '/', slugify(title.replace('How to build an ', '')).replace('-', ' '),
        title.replace('How to', 'How do I') + '?', apps, 'AI agents + approvals', 'TechArticle + HowTo + FAQPage', tier(*apps),
        'Show the plain-words job description, the tools the agent gets (' + '; '.join(f'{name(a)}: ' + tools(a, 4) for a in apps) + '), which steps wait for approval, and a sample run log.',
        '/product/agents/; /enterprise/ai-governance/; ' + '; '.join(f'/mcp/{a}/' for a in apps), 1600)

OPS = [
    ('How to ask one question across all your company apps', 'Chat'),
    ('How to find a customer across your CRM, help desk and billing at once', 'Chat'),
    ('How to build a lead tracker without a database', 'Tables'),
    ('How to build an approval workflow for purchases', 'Workflows + approvals'),
    ('How to build a client onboarding checklist that runs itself', 'Workflows + Tables'),
    ('How to replace a messy Google Sheet with a real internal tool', 'Tables'),
    ('How to schedule a workflow to run every Monday morning', 'Workflows'),
    ('How to retry failed automation runs without losing data', 'Workflows'),
    ('How to move your Zapier zaps to VirtuosoBuild', 'Workflows'),
    ('How to move your Make scenarios to VirtuosoBuild', 'Workflows'),
    ('How to migrate from n8n to a hosted automation platform', 'Workflows'),
    ('How to give your team AI automation without sharing API keys', 'Connections + roles'),
    ('How to set up roles and permissions for automation builders', 'Roles and access'),
    ('How to keep a run history for audits', 'Run history'),
    ('How to estimate the cost of your automations before you switch', 'Pricing'),
    ('How to self-host VirtuosoBuild on your own servers', 'Hosting'),
    ('How to connect a custom API when there is no integration yet', 'HTTP + webhooks'),
    ('How to trigger a workflow from a webhook', 'Webhooks'),
    ('How to use Claude or GPT inside a workflow step', 'AI steps'),
    ('How to pick between a workflow and an AI agent for a task', 'Workflows + AI agents'),
]
for title, feat in OPS:
    add('How-to', 'Product how-to', title, '/how-to/' + slugify(title.replace('How to ', '')) + '/', slugify(title.replace('How to ', '')).replace('-', ' '),
        title.replace('How to', 'How do I') + '?', [], feat, 'TechArticle + HowTo + FAQPage', 1 if 'Zapier' in title or 'Make' in title or 'question' in title else 2,
        'Use exact VirtuosoBuild screen and button names. Add a short "when not to do this" section.', '/product/workflows/; /product/tables/; /product/chat/; /pricing/', 1400)

assert len(ROWS) == 500, len(ROWS)
seen = set()
for r in ROWS:
    assert r['url'] not in seen, r['url']
    seen.add(r['url'])

ORDER = {'MCP buyer guide': 0, 'Comparison': 0, 'Best-of list': 1, 'Alternatives list': 0, 'MCP setup guide': 2, 'MCP task guide': 3,
         'Workflow recipe': 4, 'Agent build guide': 3, 'Product how-to': 2}
ROWS.sort(key=lambda r: (r['tier'], ORDER[r['format']]))
spread = {}
for r in ROWS:
    spread.setdefault((r['tier'], r['cluster']), []).append(r)
for group in spread.values():
    for i, r in enumerate(group):
        r['_pos'] = (i + 0.5) / len(group)
ROWS.sort(key=lambda r: (r['tier'], r['_pos']))
for r in ROWS:
    del r['_pos']
WEEKS = 20
for i, r in enumerate(ROWS):
    r['id'] = f'VB-{i + 1:03d}'
    r['wave'] = i // 100 + 1
    r['publish_week'] = i // (500 // WEEKS) + 1
    r['funnel'] = 'BOFU'

COLS = ['id', 'wave', 'publish_week', 'cluster', 'format', 'title', 'url', 'primary_keyword', 'ai_prompt', 'funnel', 'apps', 'vb_feature',
        'schema', 'facts_to_include', 'internal_links', 'word_target', 'cta', 'tier']
with open(os.path.join(HERE, 'articles.csv'), 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=COLS)
    w.writeheader()
    w.writerows(ROWS)

from collections import Counter
print('rows', len(ROWS))
print(Counter(r['cluster'] for r in ROWS))
print(Counter(r['format'] for r in ROWS))
print(Counter((r['wave'], r['cluster']) for r in ROWS))
