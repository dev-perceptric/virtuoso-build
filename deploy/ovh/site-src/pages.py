def team(slug, name, h1, lede, pains, jobs, faqs, cta_h2):
    return {
        'title': f'{name} teams',
        'desc': lede,
        'blocks': [
            {'type': 'hero', 'eye': f'For {name.lower()} teams' if name not in ('HR', 'IT') else f'For {name} teams', 'h1': h1, 'lede': lede},
            {'type': 'steps', 'h2': 'The work that keeps piling up.',
             'lede': "Most teams lose hours each week to the same few jobs. Here's where VirtuosoBuild helps first.",
             'items': [(t, p, None, None) for t, p in pains]},
            {'type': 'cards', 'sunk': True, 'h2': 'Jobs you can hand off this week.',
             'lede': 'Each one is a flow or an agent. Start from the idea, ask Chat to build it, and change anything you like.',
             'items': [{'h3': t, 'p': p, 'try': tr, 'logos': lg} for t, p, tr, lg in jobs]},
            {'type': 'faq', 'items': faqs},
            {'type': 'cta', 'h2': cta_h2,
             'lede': "Pick the one task your team repeats every week. It's usually the best place to start, since the time savings are easy to see."},
        ],
    }


COMMON_FAQ = [
    ("Do we need someone who codes?", "No. You can describe what you want in Chat and it builds the flow for you. If you ever want more control, the builder lets you change every step."),
    ("Will it work with our apps?", "Most likely. There are 750+ apps ready to connect, and you can usually connect others too, as long as they let outside software in (that's called an API)."),
]

PAGES = {
    '/product/chat/': {
        'title': 'Chat',
        'desc': 'Ask a question once and get an answer from every app you use. Chat can also build the flow for you.',
        'blocks': [
            {'type': 'hero', 'eye': 'Chat', 'h1': 'Ask anything. Every app answers.',
             'lede': "Chat looks across the apps you've connected, so you get one clear answer instead of ten open tabs. When the answer points to a job, Chat can build the flow for you."},
            {'type': 'steps', 'h2': 'From question to answer in seconds.',
             'lede': "You don't need special words or a report builder. Ask the way you'd ask a coworker who knows every system.",
             'items': [('Connect your apps', 'Sign in to each app one time. Chat can then read from all of them.', '750+', 'apps you can connect'),
                       ('Ask in plain words', 'Type your question. Chat finds the right apps and pulls the facts together.', '1', 'answer, with every source'),
                       ('Turn it into a flow', 'If you need the same answer every week, ask Chat to make it a flow.', '0', 'lines of code needed')]},
            {'type': 'cards', 'sunk': True, 'h2': 'Questions teams ask on day one.',
             'lede': 'Here are a few real questions that pull from more than one app at a time.',
             'items': [
                 {'h3': 'Sales', 'p': '"Which deals over $10k went quiet this month?"', 'try': 'CRM and inbox', 'logos': ['Salesforce', 'Gmail']},
                 {'h3': 'Support', 'p': '"Which customers opened a ticket and renew this month?"', 'try': 'Help desk and CRM', 'logos': ['Zendesk', 'HubSpot']},
                 {'h3': 'Finance', 'p': '"How much did we pay for software tools last quarter?"', 'try': 'Books and sheets', 'logos': ['QuickBooks', 'Google Sheets']},
                 {'h3': 'Operations', 'p': '"Post every new Stripe payment over $1,000 in #wins."', 'try': 'Builds a flow', 'logos': ['Stripe', 'Slack']},
                 {'h3': 'Marketing', 'p': '"Which sign-ups this week came from our newsletter?"', 'try': 'Email and CRM', 'logos': ['Mailchimp', 'HubSpot']},
                 {'h3': 'Leadership', 'p': '"Give me a short summary of last week across sales and support."', 'try': 'Weekly snapshot', 'logos': ['Salesforce', 'Zendesk']},
             ]},
            {'type': 'reuse', 'id': 'workspace'},
            {'type': 'faq', 'items': [
                ("Can Chat see everything in our apps?", "Chat only sees the apps you've connected, and it follows the access you set for each project. That way each team sees its own data."),
                ("Which AI model does Chat use?", "You choose. Add your own key for OpenAI, Anthropic or another provider, and pick the model that fits your budget."),
                ("Can Chat change things, or only read?", "It can do both when you allow it. Steps that change live data can ask for your approval first, so nothing happens by surprise."),
            ] + COMMON_FAQ},
            {'type': 'cta', 'h2': 'Ask your first question today.',
             'lede': "Connect two apps you use every day and ask something you'd normally dig for. It's a quick way to see how much time Chat can save."},
        ],
    },
    '/product/mcp/': {
        'title': 'MCP server',
        'desc': 'One MCP server for all of VirtuosoBuild, so Claude, ChatGPT, Cursor and 11 other AI apps can run the tools and flows you allow.',
        'blocks': [
            {'type': 'hero', 'eye': 'MCP server', 'h1': 'Your tools, inside Claude and ChatGPT.',
             'lede': "VirtuosoBuild comes with an MCP server. MCP is a shared standard that lets AI assistants use outside tools, so the assistant you already like can run the flows and actions you choose."},
            {'type': 'steps', 'h2': 'Three steps, about five minutes.',
             'lede': "You don't need to write any code. If you can copy a link, you can set this up.",
             'items': [('Copy your server link', 'Open the MCP page and copy the server link from the Connect tab.', '1', 'link for everything'),
                       ('Add it to your AI app', 'Paste the link into Claude, ChatGPT, Cursor or another MCP app, then sign in to approve it.', '14', 'AI apps with guided setup'),
                       ('Pick what it can run', 'For each project, choose whether the assistant can edit flows, run them or delete things.', '100%', 'in your control')]},
            {'type': 'cards', 'sunk': True, 'h2': 'Ask your assistant. It does the work.',
             'lede': 'Once your server is connected, a simple request in your AI app can reach your real business tools.',
             'items': [
                 {'h3': 'Run a flow', 'p': 'Say "send this week\'s report" and your saved flow runs, start to finish.', 'try': 'Any flow', 'logos': ['Claude']},
                 {'h3': 'Look up a customer', 'p': 'Ask about an account and get the latest from your CRM and help desk.', 'try': 'find_customer', 'logos': ['HubSpot', 'Zendesk']},
                 {'h3': 'Create an invoice', 'p': 'Describe the order and the assistant drafts the invoice for you.', 'try': 'create_invoice', 'logos': ['QuickBooks', 'Stripe']},
                 {'h3': 'Post an update', 'p': 'Ask it to share a note with the team in the right channel.', 'try': 'post_message', 'logos': ['Slack', 'Microsoft Teams']},
                 {'h3': 'Add a row', 'p': 'Log a lead, a request or an order straight into one of your tables.', 'try': 'Tables', 'logos': ['Google Sheets', 'Airtable']},
                 {'h3': 'Work from your editor', 'p': 'Developers can call the same tools from Cursor while they code.', 'try': 'Cursor and more', 'logos': ['OpenAI', 'Claude']},
             ]},
            {'type': 'faq', 'items': [
                ("Which apps can connect to it?", "Any app that supports MCP. The setup page walks you through 14 of them, including Claude, ChatGPT, Claude Code, Cursor, VS Code and Gemini CLI."),
                ("Is it safe to let an assistant run our tools?", "The assistant has to sign in before it can do anything, and you choose per project whether it can edit flows, run them or delete things. Flows that change live data can include a step that waits for a person to approve."),
                ("Does each team get its own settings?", "Yes. There's one server link, and the tools it can use are set separately for each project."),
            ] + COMMON_FAQ},
            {'type': 'cta', 'h2': 'Bring your tools to your assistant.',
             'lede': "Set up one flow, connect your server, and try running it from Claude or ChatGPT. It's a fun first win."},
        ],
    },
    '/product/agents/': {
        'title': 'AI agents',
        'desc': 'Describe a job in plain words. An AI agent works through every step across your apps and asks you before anything important.',
        'blocks': [
            {'type': 'hero', 'eye': 'AI agents', 'h1': 'Hand off the whole job.',
             'lede': "Tell an agent what you need the way you'd tell a coworker. It plans the steps, uses your apps, and checks with you before anything that matters."},
            {'type': 'steps', 'h2': 'You set the goal. The agent does the rest.',
             'lede': "Agents are great for work that needs a little judgment, like reading an email and deciding what to do with it.",
             'items': [('Describe the job', 'Write what you want done in a few plain sentences.', '1', 'short description'),
                       ('It plans and works', 'The agent picks the apps, runs the steps, and keeps a log you can read.', '750+', 'apps it can use'),
                       ('You approve what matters', 'Money, customers and live systems can wait for your yes.', '1 click', 'to approve')]},
            {'type': 'reuse', 'id': 'agents'},
            {'type': 'cards', 'h2': 'Agents teams start with.',
             'lede': 'These are a few of the most common first agents. Each one takes about an afternoon to set up.',
             'items': [
                 {'h3': 'Support triage', 'p': 'Reads new tickets, answers the easy ones, and hands the rest to a person with a summary.', 'try': 'Support', 'logos': ['Zendesk', 'Slack']},
                 {'h3': 'Invoice intake', 'p': 'Finds invoices in the inbox, matches them to orders, and asks before paying.', 'try': 'Finance', 'logos': ['Gmail', 'QuickBooks']},
                 {'h3': 'Lead research', 'p': 'Looks up each new demo request, scores it, and sends it to the right rep.', 'try': 'Sales', 'logos': ['HubSpot', 'LinkedIn']},
                 {'h3': 'Weekly report', 'p': 'Gathers numbers from a few apps and posts one short summary every Monday.', 'try': 'Operations', 'logos': ['Stripe', 'Google Sheets']},
                 {'h3': 'New hire helper', 'p': 'Sets up accounts, adds people to channels, and books their first check-in.', 'try': 'HR and IT', 'logos': ['Google Calendar', 'Slack']},
                 {'h3': 'Bug intake', 'p': 'Reads new bug reports, finds similar issues, and routes them to the right team.', 'try': 'Engineering', 'logos': ['Linear', 'Jira']},
             ]},
            {'type': 'faq', 'items': [
                ("What's the difference between an agent and a flow?", "A flow follows the same steps every time, which is perfect for steady jobs. An agent decides the steps as it goes, which helps when each case is a bit different."),
                ("Can an agent make mistakes?", "It can, like any new teammate. That's why you can require approval before risky steps and read a full log of every run."),
                ("Which AI models can agents use?", "You pick. Add your own keys for OpenAI, Anthropic or Google and choose a model for each agent."),
            ] + COMMON_FAQ},
            {'type': 'cta', 'h2': 'Put your first agent to work.',
             'lede': "Start with something small and low-risk, like a daily summary. Once you're confident in how it works, you can give it larger tasks."},
        ],
    },
    '/product/workflows/': {
        'title': 'Workflows',
        'desc': 'Build flows that run on a schedule or when something happens. Start from Chat, then fine-tune every step in the builder.',
        'blocks': [
            {'type': 'hero', 'eye': 'Workflows', 'h1': 'Set it up once. It keeps running.',
             'lede': "Workflows handle the steady, repeat work your team does every day. Describe it in Chat to get a first draft, then shape each step in the builder."},
            {'type': 'steps', 'h2': 'Three parts to every flow.',
             'lede': 'Every flow has a starting point, a few steps, and a switch to turn it on. That simple shape covers most jobs.',
             'items': [('Pick a trigger', 'Start at a set time, or when something happens in one of your apps.', '24/7', 'always listening'),
                       ('Add the steps', 'Choose apps and actions, add AI where it helps, and branch when you need to.', '750+', 'apps to choose from'),
                       ('Turn it on', 'Test it once, then publish. Every run shows up in your history.', '1', 'switch to go live')]},
            {'type': 'reuse', 'id': 'builder'},
            {'type': 'cards', 'h2': 'Everything a real flow needs.',
             'lede': "Simple flows stay simple. When a job gets tricky, these pieces are ready for you.",
             'items': [
                 {'h3': 'Schedules', 'p': 'Run every hour, every Monday, or on the last day of the month.', 'try': 'Timer', 'logos': ['Google Calendar']},
                 {'h3': 'App events', 'p': 'Start when a form is sent, a deal closes, or a payment comes in.', 'try': 'Triggers', 'logos': ['Typeform', 'Stripe']},
                 {'h3': 'Webhooks', 'p': 'Give any system a link to call, and your flow starts right away.', 'try': 'Webhook', 'logos': ['Webhook']},
                 {'h3': 'Branches and loops', 'p': 'Take a different path for each case, or repeat a step for every row.', 'try': 'Logic', 'logos': ['Google Sheets']},
                 {'h3': 'Approvals', 'p': 'Pause the flow until the right person says yes or no.', 'try': 'Human step', 'logos': ['Slack', 'Gmail']},
                 {'h3': 'Code steps', 'p': 'Write TypeScript for the one step that needs it, and keep the rest visual.', 'try': 'Code', 'logos': ['HTTP']},
             ]},
            {'type': 'faq', 'items': [
                ("What happens if a step fails?", "Failed steps try again on their own. If the run still fails, you get an alert and can see exactly which step broke and why."),
                ("Can I test before going live?", "Yes. You can test each step with real data, then publish once you're happy with it."),
                ("Can flows use AI?", "Yes. Add an AI step to sort, summarize or write, using your own model keys."),
            ] + COMMON_FAQ},
            {'type': 'cta', 'h2': 'Build your first flow today.',
             'lede': "Pick one job your team does by hand every week. It helps to start small, since a quick win makes the next flow easier."},
        ],
    },
    '/product/tables/': {
        'title': 'Tables',
        'desc': 'Keep shared records that your flows and agents can read and write, without setting up a database.',
        'blocks': [
            {'type': 'hero', 'eye': 'Tables', 'h1': 'Shared records without a database.',
             'lede': "Tables give your team a simple place to keep lists, requests and records. Your flows and agents can read and update them, so the data stays fresh without anyone copying it around."},
            {'type': 'steps', 'h2': 'Like a spreadsheet that works with your flows.',
             'lede': "If you've used a spreadsheet, you already know how to use Tables.",
             'items': [('Make a table', 'Add the columns you need, or import a CSV to start fast.', '1', 'minute to set up'),
                       ('Connect your flows', 'Flows and agents can add rows, update them, and look things up.', '2-way', 'read and write'),
                       ('Share it', 'Your whole project can see the table, so everyone works from the same list.', '1', 'source of truth')]},
            {'type': 'reuse', 'id': 'workspace'},
            {'type': 'cards', 'sunk': True, 'h2': 'What teams keep in Tables.',
             'lede': 'A good rule is to use a table for any list that more than one flow needs to see.',
             'items': [
                 {'h3': 'Lead list', 'p': 'New leads land here with a score, so sales always knows who to call next.', 'try': 'Sales', 'logos': ['HubSpot']},
                 {'h3': 'Request queue', 'p': 'Collect requests from a form and track each one until it is done.', 'try': 'Operations', 'logos': ['Typeform']},
                 {'h3': 'Order log', 'p': 'Every new order gets a row, ready for reports and follow-ups.', 'try': 'E-commerce', 'logos': ['Shopify']},
                 {'h3': 'Content calendar', 'p': 'Plan posts, and let a flow publish them when the date comes.', 'try': 'Marketing', 'logos': ['WordPress']},
                 {'h3': 'Onboarding tracker', 'p': 'See which new hires have their accounts, training and check-ins.', 'try': 'HR', 'logos': ['Google Calendar']},
                 {'h3': 'Vendor list', 'p': 'Keep contacts, contract dates and renewal reminders in one place.', 'try': 'Finance', 'logos': ['Gmail']},
             ]},
            {'type': 'faq', 'items': [
                ("Do I need to know databases?", "No. Tables work like a simple spreadsheet. You add columns and rows, and that's it."),
                ("Can I import data I already have?", "Yes. You can bring in a CSV file to fill a table in one step."),
                ("When should I use a table instead of Google Sheets?", "Google Sheets is great when people edit by hand a lot. Tables shine when flows and agents do most of the reading and writing, since they're built right into VirtuosoBuild."),
            ]},
            {'type': 'cta', 'h2': 'Start your first table.',
             'lede': 'Try moving one shared list into Tables and connect a flow to it. You will see the updates happen on their own.'},
        ],
    },
    '/integrations/': {
        'title': 'Integrations',
        'desc': 'Connect 750+ apps to VirtuosoBuild, and add most other apps too.',
        'blocks': [
            {'type': 'hero', 'eye': 'Integrations', 'h1': '750+ apps, ready to plug in.',
             'lede': "Connect the tools your business already runs on. Sign in to each one once, and every flow, agent and teammate in your project can use it."},
            {'type': 'reuse', 'id': 'integrations'},
            {'type': 'cards', 'sunk': True, 'h2': 'Popular apps by team.',
             'lede': 'Here are some of the apps teams connect first. The full list has hundreds more.',
             'items': [
                 {'h3': 'Sales and CRM', 'p': 'Keep deals, contacts and follow-ups in sync.', 'try': 'CRM', 'logos': ['Salesforce', 'HubSpot', 'Pipedrive']},
                 {'h3': 'Support', 'p': 'Sort tickets and answer faster with the full story.', 'try': 'Help desk', 'logos': ['Zendesk', 'Intercom']},
                 {'h3': 'Finance', 'p': 'Move invoices, payments and reports without copy and paste.', 'try': 'Money', 'logos': ['QuickBooks', 'Xero', 'Stripe']},
                 {'h3': 'Work and projects', 'p': 'Create tasks and keep boards up to date.', 'try': 'Projects', 'logos': ['Asana', 'Jira', 'monday.com']},
                 {'h3': 'Chat and email', 'p': 'Send updates where your team already talks.', 'try': 'Messages', 'logos': ['Slack', 'Microsoft Teams', 'Gmail']},
                 {'h3': 'AI models', 'p': 'Use the model you like for each step or agent.', 'try': 'AI', 'logos': ['OpenAI', 'Claude', 'Gemini']},
             ]},
            {'type': 'faq', 'items': [
                ("What if my app isn't on the list?", "You can still connect it. Most apps let outside software in through something called an API, and VirtuosoBuild has a step made for that."),
                ("Are my app logins safe?", "Yes. Each connection is encrypted, and you choose which projects can use it."),
                ("Do I have to connect an app more than once?", "No. Connect it one time, and every flow and agent in that project can use it."),
            ]},
            {'type': 'cta', 'h2': 'Connect your first two apps.',
             'lede': 'Pick two apps you switch between all day. Connecting them is often the fastest way to find your first flow.'},
        ],
    },
    '/solutions/': {
        'title': 'Solutions',
        'desc': 'See how marketing, sales, support, operations, finance, HR, engineering and IT teams use VirtuosoBuild.',
        'blocks': [
            {'type': 'hero', 'eye': 'Solutions', 'h1': 'Built for every team.',
             'lede': "Every team has work that repeats each week. Pick your team below to see the jobs people hand off first."},
            {'type': 'cards', 'h2': 'For the teams that run the business.',
             'lede': 'These teams usually start with reports, follow-ups and approvals.',
             'items': [
                 {'h3': 'Marketing', 'href': '/solutions/marketing/', 'p': 'Launch campaigns without waiting on engineers.', 'logos': ['Mailchimp', 'WordPress']},
                 {'h3': 'Sales', 'href': '/solutions/sales/', 'p': 'Follow up with every lead the same day.', 'logos': ['Salesforce', 'HubSpot']},
                 {'h3': 'Customer support', 'href': '/solutions/support/', 'p': 'Reply faster with the full story in front of you.', 'logos': ['Zendesk', 'Intercom']},
                 {'h3': 'Operations', 'href': '/solutions/operations/', 'p': 'Automate recurring weekly work.', 'logos': ['Google Sheets', 'Slack']},
                 {'h3': 'Finance', 'href': '/solutions/finance/', 'p': 'Move approvals out of the spreadsheet.', 'logos': ['QuickBooks', 'Xero']},
                 {'h3': 'HR', 'href': '/solutions/hr/', 'p': 'Give every new hire a smooth first week.', 'logos': ['Google Calendar', 'Slack']},
             ]},
            {'type': 'cards', 'sunk': True, 'h2': 'For the teams that keep things running.',
             'lede': 'These teams usually start by reducing connection code and manual access requests.',
             'items': [
                 {'h3': 'Engineering', 'href': '/solutions/engineering/', 'p': 'Replace small scripts and custom connection code.', 'logos': ['GitHub', 'Linear']},
                 {'h3': 'IT', 'href': '/solutions/it/', 'p': 'Give and remove access on time, every time.', 'logos': ['Microsoft Teams', 'Jira']},
                 {'h3': 'Internal tools', 'href': '/solutions/internal-tools/', 'p': 'Build the small tools your team needs without a development team.', 'logos': ['Airtable', 'Typeform']},
             ]},
            {'type': 'cta', 'h2': 'Start with one team.',
             'lede': 'Most companies begin with one team and one job. Once it works, other teams usually ask for their own.'},
        ],
    },
    '/solutions/marketing/': team(
        'marketing', 'Marketing', 'Launch campaigns without waiting on engineers.',
        "Marketing moves fast, and waiting on a developer slows everything down. VirtuosoBuild lets your team connect forms, email, CRM and content tools on your own.",
        [('Leads stuck in forms', 'New sign-ups sit in a form tool until someone copies them over.'),
         ('Content made by hand', 'Every post becomes social posts, emails and tasks, one at a time.'),
         ('Reports from five tools', 'Each week someone pulls numbers from every channel into one sheet.')],
        [('Lead capture to CRM', 'When a form is sent, add the lead to your CRM and tag the campaign.', 'Lead capture', ['Typeform', 'HubSpot']),
         ('Content reuse', 'Turn a new blog post into social posts, a newsletter draft and a review task.', 'Content reuse', ['WordPress', 'Mailchimp']),
         ('Weekly channel report', 'Pull numbers from your channels and post one short summary on Monday.', 'Weekly report', ['Google Sheets', 'Slack']),
         ('Webinar follow-up', 'After an event, send each person the right follow-up email.', 'Event follow-up', ['Zoom', 'Mailchimp']),
         ('Lead scoring', 'Use AI to score each new lead and alert sales about the hot ones.', 'Lead scoring', ['OpenAI', 'Salesforce']),
         ('Social listening', 'Post new mentions of your brand to a team channel.', 'Mentions', ['LinkedIn', 'Slack'])],
        [("Can we connect our email tool and CRM?", "Yes. Popular tools like Mailchimp, HubSpot and Salesforce are ready to connect, along with hundreds more.")] + COMMON_FAQ,
        'Launch your next campaign faster.'),
    '/solutions/sales/': team(
        'sales', 'Sales', 'Follow up with every lead the same day.',
        "Speed wins deals, but CRM updates and research eat into selling time. VirtuosoBuild routes leads, does the research and keeps your CRM current.",
        [('Slow lead routing', 'New leads wait in a queue before the right rep sees them.'),
         ('Manual research', 'Reps look up every company by hand before the first call.'),
         ('Deals go quiet', "No one notices when a big deal stops moving until it's too late.")],
        [('Lead routing', 'When a form comes in, check the lead, add it to the CRM and tell the right rep.', 'Lead routing', ['HubSpot', 'Slack']),
         ('Deal research', 'An agent looks up each new account and writes a short brief for the rep.', 'Research agent', ['LinkedIn', 'Salesforce']),
         ('Quiet deal alerts', 'Every week, flag big deals with no activity and remind the owner.', 'Deal alerts', ['Salesforce', 'Gmail']),
         ('Meeting follow-up', 'After a call, send the notes and next steps, and update the deal.', 'Follow-up', ['Zoom', 'HubSpot']),
         ('Closed-won wins', 'Post every closed deal in #wins and add it to the revenue table.', 'Wins', ['Pipedrive', 'Slack']),
         ('Demo booking', 'When a demo is booked, create the deal and send a reminder.', 'Demo booking', ['Calendly', 'HubSpot'])],
        [("Does it work with our CRM?", "Yes. Salesforce, HubSpot, Pipedrive and many more are ready to connect.")] + COMMON_FAQ,
        'Give your reps more time to sell.'),
    '/solutions/support/': team(
        'support', 'Customer support', 'Reply faster with the full story.',
        "Good support needs context, and context lives in five different apps. VirtuosoBuild pulls it together and handles the easy tickets for you.",
        [('Tickets pile up', 'Simple questions take the same time as hard ones.'),
         ('Missing context', 'Agents switch tabs to find the order, the plan and past tickets.'),
         ('Slow handoffs', 'Escalations wait because no one knows who owns them.')],
        [('Ticket triage', 'Read each new ticket, tag it, and answer the easy ones with a draft.', 'Triage agent', ['Zendesk', 'OpenAI']),
         ('Customer snapshot', 'Add a summary of the account, plan and last orders to every ticket.', 'Context', ['Intercom', 'Stripe']),
         ('Refund approvals', 'Small refunds go through, and bigger ones wait for a manager.', 'Approvals', ['Stripe', 'Slack']),
         ('Escalation routing', 'Send urgent tickets to the right team channel with a short summary.', 'Escalations', ['Zendesk', 'Microsoft Teams']),
         ('Bug handoff', 'Turn a confirmed bug into an engineering issue with all the details.', 'Bug handoff', ['Intercom', 'Jira']),
         ('Happiness check', 'After a ticket closes, send a short survey and log the score.', 'Survey', ['Typeform', 'Google Sheets'])],
        [("Will customers get AI answers without a person checking?", "Only if you want that. Many teams start with drafts that a person approves, then let simple answers go out on their own later.")] + COMMON_FAQ,
        'Answer faster, starting this week.'),
    '/solutions/operations/': team(
        'operations', 'Operations', 'Automate recurring weekly work.',
        "Operations keeps everything moving, which usually means a lot of copying, checking and chasing. VirtuosoBuild does the repeat parts on a schedule.",
        [('Reports by hand', 'Someone builds the same weekly report from scratch every Monday.'),
         ('Data out of sync', 'Two systems disagree, and someone has to fix it by hand.'),
         ('Endless follow-ups', 'Reminders to vendors and teams fall through the cracks.')],
        [('Monday report', 'Gather numbers from sales, support and Stripe, and post one short report.', 'Weekly report', ['Stripe', 'Slack']),
         ('Data sync', 'Keep records matched between your CRM, sheets and tables.', 'Sync', ['HubSpot', 'Google Sheets']),
         ('Vendor reminders', 'Email vendors before deadlines and log their replies.', 'Reminders', ['Gmail', 'Airtable']),
         ('Request intake', 'Collect requests in one form and route each to the right owner.', 'Intake', ['Typeform', 'Asana']),
         ('Order follow-up', 'When an order ships, update the customer record and send a thank-you.', 'Orders', ['Shopify', 'Gmail']),
         ('Daily checks', 'Look for missing data each morning and flag it to the team.', 'Checks', ['Postgres', 'Slack'])],
        [("Can flows run on a schedule?", "Yes. Run them every hour, every morning, every Monday, or on any schedule you like.")] + COMMON_FAQ,
        'Spend less time on recurring work.'),
    '/solutions/finance/': team(
        'finance', 'Finance', 'Move approvals out of the spreadsheet.',
        "Finance work needs care, and that often means slow, manual steps. VirtuosoBuild handles the matching and chasing, and always asks before money moves.",
        [('Invoices in the inbox', 'Bills arrive by email and someone types them in.'),
         ('Approvals by email', 'Spend requests bounce around in long threads.'),
         ('Month-end scramble', 'Numbers come from many tools in the last few days.')],
        [('Invoice intake', 'Pull invoices from email, match them to orders, and ask before paying.', 'Invoice intake', ['Gmail', 'QuickBooks']),
         ('Spend approvals', 'Send each request to the right approver and log the answer.', 'Approvals', ['Slack', 'Google Sheets']),
         ('Payment alerts', 'Post large or failed payments to the finance channel right away.', 'Alerts', ['Stripe', 'Microsoft Teams']),
         ('Month-end pull', 'Gather numbers from each system into one sheet before close.', 'Month-end', ['Xero', 'Excel']),
         ('Overdue reminders', 'Send polite reminders for unpaid invoices on a schedule.', 'Collections', ['QuickBooks', 'Gmail']),
         ('Receipt matching', 'Match receipts to card charges and flag anything missing.', 'Receipts', ['Google Drive', 'Stripe'])],
        [("Will it ever pay something without asking?", "Only if you set it up that way. Most finance teams require approval for every payment step, and every run is logged.")] + COMMON_FAQ,
        'Close the month with less stress.'),
    '/solutions/hr/': team(
        'hr', 'HR', 'Give every new hire a smooth first week.',
        "Onboarding has a lot of small steps, and missing one makes a bad first impression. VirtuosoBuild runs the checklist for you, every time.",
        [('Long checklists', 'Each new hire needs accounts, channels and meetings set up by hand.'),
         ('Missed steps', 'Something small gets forgotten and the new hire waits.'),
         ('Offboarding gaps', 'Access stays open after someone leaves.')],
        [('New hire setup', 'Create accounts, add people to channels, and send a welcome note.', 'Onboarding', ['Slack', 'Google Calendar']),
         ('First-week check-ins', 'Book check-ins with the manager and a buddy automatically.', 'Check-ins', ['Google Calendar', 'Zoom']),
         ('Offboarding', 'Remove access and collect equipment when someone leaves.', 'Offboarding', ['Microsoft Teams', 'Jira']),
         ('Time-off requests', 'Send requests to the manager and update the team calendar.', 'Time off', ['Typeform', 'Google Calendar']),
         ('Candidate updates', 'Keep candidates posted as they move through each stage.', 'Hiring', ['Gmail', 'Airtable']),
         ('Policy questions', 'Answer common policy questions from your handbook in Chat.', 'Chat', ['Notion', 'Slack'])],
        [("Can we keep employee data private?", "Yes. Put HR flows in their own project, and only the people you choose can see them.")] + COMMON_FAQ,
        'Make every first day a good one.'),
    '/solutions/engineering/': team(
        'engineering', 'Engineering', 'Stop babysitting glue code.',
        "Small scripts that connect tools are easy to write and hard to keep alive. VirtuosoBuild gives them retries, logs and alerts, so your team can focus on the product.",
        [('Fragile scripts', 'Scheduled scripts break without warning, and nobody notices for days.'),
         ('Endless small asks', 'Other teams need little integrations, and they all land on your desk.'),
         ('Noisy alerts', 'Alerts go to the wrong place, or to everyone at once.')],
        [('Bug intake', 'When a bug is filed, find similar issues, label it, and route it to the owner.', 'Bug intake', ['GitHub', 'Linear']),
         ('Release notes', 'Turn merged pull requests into a short, readable update.', 'Release notes', ['GitHub', 'Slack']),
         ('Alert routing', 'Send each alert to the team that owns the service.', 'Alerts', ['Webhook', 'Microsoft Teams']),
         ('Self-serve integrations', 'Let other teams build their own flows instead of filing tickets.', 'Self-serve', ['Jira', 'Slack']),
         ('Database checks', 'Run a query each morning and flag odd numbers.', 'Checks', ['Postgres', 'MySQL']),
         ('Custom API steps', 'Call any internal API with the HTTP step or a short code step.', 'HTTP', ['HTTP', 'Webhook'])],
        [("Can we write code when we need to?", "Yes. Add a TypeScript code step anywhere in a flow, and keep the rest visual so others can follow it.")] + COMMON_FAQ,
        'Simplify how your systems connect.'),
    '/solutions/it/': team(
        'it', 'IT', 'Give and remove access on time.',
        "Access requests are simple but constant, and a missed one is a real risk. VirtuosoBuild runs each request the same way, with approvals and a record of every step.",
        [('Access requests', 'People wait for tools while requests sit in a queue.'),
         ('Missed removals', 'Old accounts stay open after people change roles or leave.'),
         ('Repeat questions', 'The same how-to questions come in every day.')],
        [('Account setup', 'Create the right accounts for each new role, with manager approval.', 'Access', ['Microsoft Teams', 'Google Drive']),
         ('Access removal', 'Close accounts the day someone leaves and log each step.', 'Offboarding', ['Slack', 'Jira']),
         ('Device requests', 'Collect requests in a form and track them to done.', 'Requests', ['Typeform', 'Jira']),
         ('Access reviews', 'Send each manager a list of their team\'s access to confirm.', 'Reviews', ['Excel', 'Gmail']),
         ('Help desk answers', 'Answer common questions from your docs in Chat.', 'Chat', ['Notion', 'Microsoft Teams']),
         ('License tracking', 'Track seats in a table and flag ones no one uses.', 'Licenses', ['Airtable', 'Slack'])],
        [("Is there a record of what each flow did?", "Yes. Every run is saved with each step's input and output, so you can check what happened and when.")] + COMMON_FAQ,
        'Clear the request queue.'),
    '/solutions/internal-tools/': team(
        'internal-tools', 'Internal tools', 'Ship the tool without a dev team.',
        "Every team needs a few small tools, like a request form or an approval queue. With Tables, forms and flows, you can build them yourself in an afternoon.",
        [('Waiting on developers', 'Small tool requests sit behind bigger projects.'),
         ('Spreadsheet sprawl', 'Important lists live in many copies of the same sheet.'),
         ('Manual approvals', 'Requests get lost in chat threads and inboxes.')],
        [('Request forms', 'Collect requests in a form and save each one to a table.', 'Forms', ['Typeform', 'Airtable']),
         ('Approval queues', 'Route each request to the right person and track the answer.', 'Approvals', ['Slack', 'Gmail']),
         ('Shared trackers', 'Replace scattered sheets with one table everyone uses.', 'Tables', ['Google Sheets', 'Notion']),
         ('Status updates', 'Post a summary of open items to the team every morning.', 'Updates', ['Slack', 'Microsoft Teams']),
         ('Simple dashboards', 'Pull numbers into a sheet that refreshes itself.', 'Reports', ['Google Sheets', 'Postgres']),
         ('Custom actions', 'Connect your own systems when you need to.', 'HTTP', ['HTTP', 'Webhook'])],
        [("Do we need a developer to build these?", "No. Most tools are a table plus a flow or two, and Chat can set them up from a short description.")] + COMMON_FAQ,
        'Build the tool your team keeps asking for.'),
    '/enterprise/': {
        'title': 'Enterprise',
        'desc': 'Roll VirtuosoBuild out to the whole company with projects, roles, encrypted connections and run history.',
        'blocks': [
            {'type': 'hero', 'eye': 'Enterprise', 'h1': 'Roll it out to everyone and stay in control.',
             'lede': "Projects, roles, run history and your own AI keys come built in from day one. That way each team can build what it needs while you keep a clear view of everything.",
             'cta': 'Talk to sales', 'cta_href': '/contact/', 'second': ('Start free trial', 'https://automations.virtuosobuild.com/sign-up'),
             'ticks': ['Rollout help', 'Priority support', 'Private instance']},
            {'type': 'reuse', 'id': 'company'},
            {'type': 'steps', 'h2': 'How a company rollout usually goes.',
             'lede': "You don't need a big launch. Most companies grow from one team to many over a few weeks.",
             'items': [('Start with one team', 'Pick a team with clear repeat work and set up their first flows.', '1', 'pilot team'),
                       ('Set roles and projects', 'Give each team its own project and decide who can build or view.', '3', 'simple roles'),
                       ('Open it up', 'Share what worked and let more teams build their own.', 'All', 'teams on one platform')]},
            {'type': 'cards', 'sunk': True, 'h2': 'Explore the details.',
             'lede': 'These pages explain how we keep your data safe and where VirtuosoBuild runs.',
             'items': [
                 {'h3': 'Security', 'href': '/enterprise/security/', 'p': 'Encrypted connections, private projects and clear roles.'},
                 {'h3': 'Hosting', 'href': '/enterprise/hosting/', 'p': 'A fully managed cloud, with a private instance for larger teams.'},
                 {'h3': 'Talk to sales', 'href': '/contact/', 'p': 'Plan your rollout with our team and get a tailored demo.'},
             ]},
            {'type': 'cta', 'h2': "Let's plan your rollout.",
             'lede': "Tell us which teams you'd like to start with, and we'll help you map out the first few weeks."},
        ],
    },
    '/enterprise/security/': {
        'title': 'Security',
        'desc': 'How VirtuosoBuild keeps your data safe: encrypted connections, private projects, roles and full run history.',
        'blocks': [
            {'type': 'hero', 'eye': 'Security', 'h1': 'Your data stays yours.',
             'lede': "Automation touches important systems, so safety is built into every part of VirtuosoBuild. Here's how we protect your apps, your data and your team.",
             'cta': 'Talk to sales', 'cta_href': '/contact/', 'second': ('Start free trial', 'https://automations.virtuosobuild.com/sign-up'),
             'ticks': ['Encrypted connections', 'Private projects', 'Run history']},
            {'type': 'cards', 'h2': 'Safety in every layer.',
             'lede': 'Each of these is on for every account from the first day.',
             'items': [
                 {'h3': 'Encrypted connections', 'p': 'App logins and keys are encrypted when stored, and they never show in plain text.'},
                 {'h3': 'Private projects', 'p': "Each team works in its own project, so one team can't see another team's flows or data."},
                 {'h3': 'Roles and access', 'p': 'Choose who can build, who can run flows, and who can only view.'},
                 {'h3': 'Human approvals', 'p': 'Require a yes before steps that move money, contact customers or change live systems.'},
                 {'h3': 'Run history', 'p': "Every run is saved with each step's input and output, so you can always check what happened."},
                 {'h3': 'Your own AI keys', 'p': 'Use your own model keys, so your data goes only to the AI providers you choose.'},
             ]},
            {'type': 'faq', 'items': [
                ("Where is our data stored?", "Your flows, runs and connections are stored in our managed cloud. Larger teams can ask about a private instance set up just for them."),
                ("Do you train AI models on our data?", "No. You bring your own AI keys, and your data is only sent to the providers you choose for each step."),
                ("Can we limit what the MCP server can do?", "Yes. For each project you choose whether connected assistants can edit flows, run them or delete things. On Enterprise you can also pick exactly which apps they can reach."),
            ]},
            {'type': 'cta', 'h2': 'Have a security question?',
             'lede': "We're happy to walk your security team through how everything works. Just reach out and we'll set up a call."},
        ],
    },
    '/enterprise/hosting/': {
        'title': 'Hosting',
        'desc': 'VirtuosoBuild runs in a fully managed cloud, with a private instance for larger teams.',
        'blocks': [
            {'type': 'hero', 'eye': 'Hosting', 'h1': 'We run it, so you can focus on the work.',
             'lede': "VirtuosoBuild is fully managed. We handle servers, updates and uptime, and larger teams can get a private instance set up just for them.",
             'cta': 'Talk to sales', 'cta_href': '/contact/', 'second': ('Start free trial', 'https://automations.virtuosobuild.com/sign-up'),
             'ticks': ['Fully managed', 'Automatic updates', 'Private instance option']},
            {'type': 'cards', 'h2': 'Two ways to run VirtuosoBuild.',
             'lede': "Most teams start on our cloud. It's the quickest way to get going, and you can move to a private instance later.",
             'items': [
                 {'h3': 'VirtuosoBuild Cloud', 'p': 'Sign up and start building right away. We take care of servers, updates and backups.', 'try': 'Free trial, then from $20 a month'},
                 {'h3': 'Private instance', 'p': 'A dedicated setup for your company, with its own resources and a rollout plan.', 'try': 'Enterprise plan'},
             ]},
            {'type': 'faq', 'items': [
                ("Do we need our own servers?", "No. Everything runs in our managed cloud, so there's nothing for your team to install or update."),
                ("Can we get a setup just for our company?", "Yes. Enterprise customers can ask for a private instance. Talk to sales and we'll walk you through it."),
                ("How do updates work?", "We roll out updates for you, so you always have the newest apps and features without any work on your side."),
            ]},
            {'type': 'cta', 'h2': 'Start on the cloud today.',
             'lede': "You can begin with a free trial, and signing up takes about a minute. If you need a private instance later, we'll help you move."},
        ],
    },
    '/pricing/': {
        'title': 'Pricing',
        'desc': 'Choose Starter at $20, Pro at $100 or Business at $200 a month, based on how much you use. Every plan starts with a free trial.',
        'blocks': [
            {'type': 'hero', 'eye': 'Pricing', 'h1': 'Choose the plan that fits your usage.',
             'lede': "Every plan starts with a free trial. The main difference between plans is how much you can use, so it's easy to move up as you automate more."},
            {'type': 'reuse', 'id': 'pricing'},
            {'type': 'faq', 'items': [
                ("Do I need a credit card for the free trial?", "No. You can sign up, build flows and agents, and use Chat without adding a card."),
                ("What do 1x, 5x and 10x usage mean?", "Usage is the AI work done for you each month, such as answering in Chat and running agents. Starter is the base amount. Pro gives you five times as much, and Business gives you ten times as much."),
                ("Can we use our own AI key?", "Yes. When you add your own key, your AI provider bills you for that work, and it doesn't count toward your plan's usage."),
                ("Can we change plans later?", "Yes. You can move up when you need more usage, or move down when you need less."),
                ("How does Enterprise pricing work?", "It depends on your teams and setup. Talk to sales and we'll put together a plan that fits."),
            ]},
            {'type': 'cta', 'h2': 'Try it free today.',
             'lede': 'Start with one flow, then choose a plan once you see how much your team uses.'},
        ],
    },
    '/contact/': {
        'title': 'Talk to sales',
        'desc': 'Book a 30-minute demo of VirtuosoBuild with our team.',
        'blocks': [
            {'type': 'hero', 'eye': 'Talk to sales', 'h1': "Let's plan your first automation.",
             'lede': "Tell us which work you'd like to automate, and we'll show you how VirtuosoBuild handles it in a 30-minute demo.",
             'cta': 'Email hello@virtuosobuild.com', 'cta_href': 'mailto:hello@virtuosobuild.com?subject=VirtuosoBuild%20demo',
             'second': ('Start free trial', 'https://automations.virtuosobuild.com/sign-up'), 'ticks': ['30-minute demo', 'Tailored to your team', 'No pressure']},
            {'type': 'steps', 'sunk': True, 'h2': 'Here is how the demo works.',
             'lede': "It's a short conversation about your team's work, and you don't need to prepare anything.",
             'items': [('Send us a note', 'Tell us your team and one job you would like to hand off.', '1', 'short email'),
                       ('Meet for 30 minutes', 'We show that job running in VirtuosoBuild with apps you use.', '30', 'minutes'),
                       ('Plan next steps', 'If it fits, we help you set up your first flows.', '1', 'clear plan')]},
            {'type': 'faq', 'h2': 'Before you write.', 'items': [
                ("What should I put in my email?", "Your team, the apps you use most, and one job that takes too long. That helps us make the demo about your work."),
                ("Is the demo free?", "Yes. There's no cost and no commitment."),
                ("Can I try it on my own first?", "Of course. The free trial needs no credit card, so you can explore before we talk."),
            ]},
        ],
    },
}


def R(title, right, items, live=False):
    return {'kind': 'rows', 'title': title, 'right': right, 'items': items, 'live': live}


def S(title, right, items, live=False):
    return {'kind': 'steps', 'title': title, 'right': right, 'items': items, 'live': live}


def C(me, ai, built=None, meta=None, file=None):
    return {'kind': 'chat', 'me': me, 'ai': ai, 'built': built, 'meta': meta, 'file': file}


def CODE(title, right, text, live=False):
    return {'kind': 'code', 'title': title, 'right': right, 'text': text, 'live': live}


def T(title, right, items):
    return {'kind': 'table', 'title': title, 'right': right, 'items': items}


def A(title, right, items):
    return {'kind': 'ask', 'title': title, 'right': right, 'items': items}


def RAD(items, person=None, title='', right='', on=0):
    return {'kind': 'radios', 'items': items, 'person': person, 'title': title, 'right': right, 'on': on}


def U(title, url, items, right='Live'):
    return {'kind': 'url', 'title': title, 'url': url, 'items': items, 'right': right}


def B(title, big, up, items):
    return {'kind': 'bars', 'title': title, 'big': big, 'up': up, 'items': items}


def AP(title, right, items):
    return {'kind': 'apps', 'title': title, 'right': right, 'items': items}


def F(title, right, items, button='Submit'):
    return {'kind': 'form', 'title': title, 'right': right, 'items': items, 'button': button}


def card(h3, p, m, wide=False):
    return {'h3': h3, 'p': p, 'mock': m, 'wide': wide}


APPROVAL = A('Waiting for you', '1 open', [('Stripe', 'Refund $2,480 to Northaven?', 'Duplicate charge found by the refund flow · earlier today'),
                                         ('Gmail', 'Send the Q3 report to the board?', 'Asked by the Weekly report agent · 1 hr ago')])
RUN = S('Run #48,213', '2.44s', [('Stripe', 'Charge in Stripe', '1.20s'), ('Gmail', 'Send the receipt', '0.38s'), ('mid', 'Picked up from the last finished step'),
                                ('Google Sheets', 'Add to revenue sheet', '0.21s'), ('Slack', 'Tell the account owner', '0.12s')])
ROLES = RAD([('Admin', 'Everything, including billing'), ('Editor', 'Build and publish flows'), ('Viewer', 'Read only')], person=('MJ', 'Maya Jones', 'maya@example.com'))
CODE_STEP = CODE('Code step', 'TypeScript', """export const code = async (inputs) => {
  const total = inputs.items
    .reduce((sum, i) => sum + i.amount, 0)
  return { total, count: inputs.items.length }
}""")
MANAGED = R('Hosting', 'Fully managed', [('cloud', 'VirtuosoBuild Cloud', 'Updates and backups handled', 'On'), ('PI', 'Private instance', 'Your own setup, on request', 'Ask')])
MANAGED['items'][0] = ('', 'VirtuosoBuild Cloud', 'Updates and backups handled', 'On')
REPORT_CHAT = C('How did the Berlin store do last week?', 'Berlin, week 14: revenue landed at $48,210, up 7.4% on the week before.', meta='Flow ran 4 steps')


def page(title, desc, eye, h1, lede, show, pts, bento_h2, cards, faqs, cta_h2, cta_lede):
    return {'title': title, 'desc': desc, 'blocks': [
        {'type': 'hero', 'eye': eye, 'h1': h1, 'lede': lede},
        {'type': 'show', 'mock': show},
        {'type': 'points', 'items': pts},
        {'type': 'bento', 'h2': bento_h2, 'items': cards},
        {'type': 'faq', 'h2': 'Common questions.', 'items': faqs},
        {'type': 'cta', 'h2': cta_h2, 'lede': cta_lede},
    ]}


NEW = {
    '/product/chat/': page(
        'Chat', 'Give your automation a chat page. People ask in their own words and the answer comes back in the same thread.',
        'Chat', 'Give your automation a chat page.',
        "Publish an automation and it gets a link you can share. People type a question, the flow runs, and the answer comes back in the same thread with text and files. You don't have to build a front end.",
        C('How did the Berlin store do last week?', 'Berlin, week 14: revenue landed at $48,210, up 7.4% on the week before. The best day was Saturday.', meta='Flow ran 4 steps', file='berlin-week-14.pdf'),
        [('The answer comes back in the thread', 'Your flow replies with formatted text and links, right where the question was asked.'),
         ('Files go both ways', 'People can upload a file in the thread, and a reply can send one back.'),
         ('We host the page', 'Publishing gives the chat its own link. There is nothing to build or deploy.')],
        'What the chat page handles for you.',
        [card('A real thread', 'People ask in their own words instead of filling in a form.', REPORT_CHAT),
         card('One shareable link', 'Publishing gives the chat a link. Drafts stay private until then.',
              R('Store Desk', 'Published', [('', 'Link', 'automations.virtuosobuild.com/chat/store-desk', ''), ('', 'Who can open it', 'Anyone with the link', ''), ('', 'Draft version', 'Stays private', '')], live=True)),
         card('Files both ways', 'People upload files, and replies can send files back.',
              C('Pull the numbers out of this for finance.', 'Done. Here is the summary for week 14.', file='march-summary.pdf')),
         card('Any steps in between', 'Route by what was asked, call any app, or hand the message to an agent.',
              T('Route the run', 'First match', [('Enterprise', 'Alert owner', 'Slack'), ('Trialing', 'Book call', 'Calendly'), ('Churn risk', 'Save task', 'HubSpot'), ('Past due', 'Retry charge', 'Stripe')])),
         card('Every message logged', 'Each message is a run you can open, read step by step, and retry.', RUN),
         card('Who can edit it', 'Only published flows open, and roles still decide who can change them.', ROLES)],
        [("How does a flow answer a chat message?", "Each message starts a run. Your steps run in order, and a reply step sends the answer back as formatted text, with a file if you need one. Each visitor keeps their own thread, so follow-up questions make sense."),
         ("Can someone who doesn't code build the flow behind it?", "Yes. They can describe what they want in Chat, and it builds a real flow using the apps and tables already connected in your project. Anyone can open it in the builder later to review or change it."),
         ("Who can open a published chat page?", "Anyone with the link, so it helps to treat the link like a key. Only published flows open, and project roles decide who can edit the flow behind it."),
         ("What if the answer takes a while?", "Chat replies work best for quick answers. For longer jobs, it's a good idea to reply right away and send the full result by email or Slack when it's ready.")],
        'Give your team a chat page to use.', "Publish a flow and share the link. You can begin with a free trial, and there's no front end to build."),

    '/product/mcp/': page(
        'MCP server', 'One MCP server for all of VirtuosoBuild. Connect Claude, ChatGPT, Cursor or 11 other AI apps and run your tools and flows from there.',
        'MCP server', 'Run your business apps from Claude or ChatGPT.',
        "Paste one link into your AI assistant and tell it what you need. It can build an automation for you, test it and run it. The link is called an MCP server, which is a standard way for AI assistants to use other tools.",
        U('MCP server', 'automations.virtuosobuild.com/mcp/platform', [('Stripe', 'Create an invoice'), ('HubSpot', 'Find a customer'), ('Slack', 'Post a message'), ('Google Sheets', 'Add a row'), ('Gmail', 'Send an email')]),
        [('One link for everything', 'Copy it from the MCP page and paste it into your AI app. Then sign in once.'),
         ('You set the limits', 'For each project, switch editing, running and deleting on or off.'),
         ('Works where you already chat', 'Guided setup for 14 AI apps, from Claude and ChatGPT to Cursor and VS Code.')],
        'What your assistant can do with it.',
        [card('Build an automation', 'Describe the job in your own words, and your assistant puts the flow together.',
              C('When someone fills in our contact form, tell sales in Slack.', "Done. I built the flow and tested it. Want me to turn it on?")),
         card('Run a whole flow', 'Ask for the weekly report and the saved flow runs from start to finish.', RUN),
         card('Look things up', 'Find a customer, an order or a ticket across your apps.',
              C('What plan is Wren Labs on, and do they have open tickets?', 'Wren Labs is on Team. They have one open ticket about a billing question from Tuesday.')),
         card('Take actions', 'Create an invoice, post a message, or add a row to a table.',
              R('Tools', '3 on', [('Stripe', 'Create an invoice', 'Can change', 'On'), ('HubSpot', 'Find a customer', 'Can look', 'On'), ('Slack', 'Post a message', 'Can change', 'On'), ('Postgres', 'Look up data', 'Can look', 'Off')])),
         card('Ask you first', 'A flow that changes live data can wait for a person to approve it first.', APPROVAL),
         card('Each team stays separate', "Tool settings are set per project, so each team decides what its assistant can do.",
              R('Projects', '3 projects', [('S', 'Sales', 'Edit and run', 'On'), ('F', 'Finance', 'View only', 'On'), ('S', 'Support', 'Edit and run', 'On')]))],
        [("Which apps can connect?", "Any AI app that supports MCP. The setup page walks you through 14 of them, including Claude, ChatGPT, Claude Code, Cursor, VS Code and Gemini CLI."),
         ("Is it safe to let an assistant use our tools?", "The assistant has to sign in first, and you choose per project whether it can edit flows, run them or delete things. Flows that change live data can ask a person first."),
         ("Do I have to build anything?", "No. It's already running. Copy the link and sign in from your AI app to start using it."),
         ("Does it cost extra?", "No. The MCP server is included on every plan.")],
        'Bring your tools into your assistant.', "Turn on a few tools, paste the link into Claude or ChatGPT, and ask it to complete a real task."),

    '/integrations/': {
        'title': 'Integrations',
        'desc': 'Automate the apps you already use. Move data, send messages and update records across 750+ apps without glue code.',
        'blocks': [
            {'type': 'hero', 'eye': 'Integrations', 'h1': 'Automate the apps you already use.',
             'lede': "Move data, send messages and update records between 750+ apps without writing connection code. Connect each app once, and every flow and agent in your project can use it."},
            {'type': 'reuse', 'id': 'integrations'},
            {'type': 'bento', 'sunk': True, 'h2': 'What every integration gives you.', 'items': [
                card('Triggers and actions', 'Start a flow when something happens, then act in any app.',
                     S('New order to thank-you', 'Live', [('Shopify', 'New order', '0.10s'), ('Airtable', 'Add to customers', '0.32s'), ('Gmail', 'Send thank-you', '0.41s')], live=True)),
                card('Connect once', 'Sign in one time. Keys are encrypted and shared across your project.',
                     R('Connections', 'Encrypted', [('Stripe', 'Stripe', 'prod/stripe', '••••8f21'), ('HubSpot', 'HubSpot', 'sales/hubspot', '••••4b0c'), ('Postgres', 'Postgres', 'data/warehouse', '••••1d55')], live=True)),
                card('AI built in', 'Ask, summarize, sort and pull data out of text with the model you choose.',
                     AP('AI providers', '4 ready', ['OpenAI', 'Claude', 'Gemini', 'Perplexity', 'OpenAI', 'Claude'])),
                card('Anything with an API', 'If an app lets outside software in, you can usually connect it.',
                     CODE('HTTP request', 'POST', 'POST https://api.example.com/v1/orders\nAuthorization: Bearer ••••\n\n{ "sku": "VB-204", "qty": 3 }')),
            ]},
            {'type': 'faq', 'h2': 'Common questions.', 'items': [
                ("What if my app isn't on the list?", "You can still connect it. Most apps let outside software in through something called an API, and there's a step made for that."),
                ("Are my app logins safe?", "Yes. Each connection is encrypted, and you choose which projects can use it."),
                ("Do I have to connect an app more than once?", "No. Connect it one time, and every flow and agent in that project can use it."),
            ]},
            {'type': 'cta', 'h2': 'Connect your first two apps.', 'lede': 'Pick two apps you switch between all day. Connecting them is often the fastest way to find your first flow.'},
        ],
    },

    '/product/agents/': page(
        'AI agents', 'Build an AI agent that works in your apps. You set the goal and pick the tools. It plans the steps and asks for approval before important actions.',
        'AI agents', "Meet the agent your team has been waiting for",
        "Set the goal, then choose the apps, flows and files it can use. You decide which steps need your approval, so you can hand over more as your trust grows.",
        A('Agent run', 'Needs you', [('QuickBooks', 'Pay $4,200 to Maple Studio?', 'Invoice #INV-2043 matched to PO-1183 · under Q3 budget'), ('Gmail', 'Reply to Maple with the payment date?', 'Drafted by the agent · waiting')]),
        [('Tools you choose', 'Any app action, one of your own flows, an MCP server, or files for it to read.'),
         ('The model you pick', 'Add your own key for OpenAI, Anthropic or Gemini and choose a model per agent.'),
         ('Approval where it matters', 'Put an approval in front of any step that matters before it runs.')],
        'How you decide what an agent can do.',
        [card('Locked inputs', "Set the values the agent can't change, and let it fill in the rest.",
              R('Send invoice', 'Tool', [('', 'Currency', 'Locked to USD', 'Locked'), ('', 'Approver', 'Locked to finance@', 'Locked'), ('', 'Amount', 'Agent decides', 'Open')])),
         card('Your own model', 'OpenAI, Anthropic, Gemini or Perplexity, using your own keys.',
              AP('AI providers', '3 of 4', ['OpenAI', 'Claude', 'Gemini', 'Perplexity', 'OpenAI', 'Claude'])),
         card('Outside MCP servers', 'Let the agent use other MCP servers you trust, too.',
              U('External MCP', 'mcp.yourcompany.com/tools', [('Linear', 'create_issue'), ('Notion', 'search_docs')])),
         card('Human approvals', 'The run waits for one person to approve before it acts.', APPROVAL),
         card('A log of every step', 'Every tool call is written to the run log, so you can read what it did.', RUN),
         card('Your own flows as tools', 'Give the agent a flow you already trust, and it can call it like any other tool.',
              C('Onboard Piera as a new customer.', 'I ran your "New customer" flow: account created, welcome email sent, and a kickoff call booked for Thursday.',
                built=[('HubSpot', 'Created the account'), ('Gmail', 'Sent the welcome email'), ('Google Calendar', 'Booked the kickoff call')]))],
        [("What's the difference between an agent and a flow?", "A flow follows the same steps every time, which is great for steady jobs. An agent decides the steps as it goes, which helps when each case is a bit different."),
         ("Can we use our own models and keep the keys in one place?", "Yes. An admin adds the provider keys once, and builders choose a model. They never see the key itself."),
         ("Can an agent make mistakes?", "It can, like any new teammate. That's why you can require approval before risky steps and read a full log of every run."),
         ("Can Claude or ChatGPT build flows for us?", "Yes. Connect your project's MCP server, and your assistant can run and build with the tools you allow.")],
        'Put your first agent to work.', "Start with something small and low-risk, like a daily summary. Once you're confident in how it works, you can give it larger tasks."),

    '/product/tables/': page(
        'Tables', 'Store your data with no database to set up. Flows create, find and update rows, and agents read the same data.',
        'Tables', 'Store your data, no database needed.',
        "Tables give your team a simple place to keep records. Your flows create, find and update rows, a change can start a run, and your agents can read the same data.",
        T('Customers', '1,284 rows', [('Verano Coffee', 'Active', '$6,400'), ('Piera', 'Trial', '$2,800'), ('Wren Labs', 'Active', '$5,100'), ('Northaven', 'Active', '$9,750'), ('Halcyon Press', 'Trial', '$1,900'), ('Maple Studio', 'Active', '$4,200')]),
        [('Typed fields', 'Text, number, date and single-select, added like a spreadsheet column.'),
         ('Every operation', 'Create, find, update and delete rows from any step in a flow.'),
         ('Changes start flows', 'A new, edited or deleted row can start a flow right away.')],
        'What you can do with a table.',
        [card('Typed fields', 'Text, number, date and single-select. Nothing to migrate or connect.',
              R('Fields', '4 fields', [('', 'Company', 'Text', ''), ('', 'Status', 'Single-select', ''), ('', 'MRR', 'Number', ''), ('', 'Renews on', 'Date', '')])),
         card('Edit rows in place', 'Whoever owns the data can fix a row right in the table.',
              T('Requests', '86 rows', [('New laptop for Sam', 'Done', 'IT'), ('Access to Stripe', 'Open', 'Finance'), ('Desk move', 'Open', 'Ops')])),
         card('Change triggers', 'A new, edited or deleted row starts a flow the moment it happens.',
              S('Row added', 'Live', [('Airtable', 'New row in Customers', '0.05s'), ('Slack', 'Post in #new-customers', '0.31s'), ('Gmail', 'Send welcome email', '0.44s')], live=True)),
         card('A history of every write', 'Each write is a step in a run you can read back.', RUN),
         card('Agents can read it', 'Your agents read and write the same tables through MCP.',
              C('Which trial customers renew this month?', 'Two of them: Piera on the 18th and Halcyon Press on the 27th.')),
         card('Access by project', 'Projects and roles decide who can edit a table, the same as a flow.', ROLES)],
        [("What can a flow do with a table?", "Create, find, update and delete rows, filtered by any field. A new, edited or deleted row can also start a flow the moment it happens."),
         ("Can we keep each team's data separate?", "Yes. Projects are the boundary, so someone in one project can't see another project's tables."),
         ("Can I import data I already have?", "Yes. You can bring in a CSV file to fill a table in one step."),
         ("When should I use a table instead of Google Sheets?", "Google Sheets is great when people edit by hand a lot. Tables shine when flows and agents do most of the reading and writing.")],
        'Start your first table.', 'Move one shared list into Tables and connect a flow to it. You will see the updates happen on their own.'),

    '/product/workflows/': page(
        'Workflows', 'Build automations without writing code. Pick a trigger, add the apps and steps you need, and publish.',
        'Workflows', 'Build automations without writing code.',
        "Pick a trigger, add the apps and steps you need, and publish. Runs are saved as they go, so an interruption doesn't lose work, and every run is kept so you can check it and retry.",
        S('New lead to Slack', 'Live', [('Webhook', 'New form sent', '0.02s'), ('OpenAI', 'Sort the lead', '1.10s'), ('mid', 'Hot lead'), ('HubSpot', 'Create the deal', '0.36s'), ('Slack', 'Tell sales', '0.12s')], live=True),
        [('750+ apps, plus your own', 'Pick from the list, and connect most other apps too.'),
         ('Branches and loops', 'Send the run down different paths, and repeat steps for every item in a list.'),
         ('Every run is kept', 'Each run keeps its inputs and outputs, so you can retry the step that failed.')],
        'What else the builder does.',
        [card('Any trigger', 'A set time, something happening in one of your apps, or a click from you.',
              R('Triggers', '4 kinds', [('Webhook', 'Webhook', 'Any system can start it', ''), ('Google Calendar', 'Schedule', 'Every Monday at 9:00', ''), ('Stripe', 'App event', 'New payment', ''), ('', 'Manual', 'Run it from a button', '')])),
         card('Test every step', 'Run one step on real data and read its output before you publish.',
              CODE('Test result', 'Passed', '{\n  "lead": "Wren Labs",\n  "score": 87,\n  "label": "hot"\n}', live=True)),
         card('Code steps', 'Write TypeScript in any step that needs it.', CODE_STEP),
         card('Routers and loops', 'Branch on a condition, catch everything else, and repeat over a list.',
              T('Router', 'First match', [('Score over 80', 'Hot', 'Tell sales'), ('Score 40 to 80', 'Warm', 'Nurture'), ('Everything else', 'Cold', 'Newsletter')])),
         card('Runs that pick up again', 'If something breaks mid-run, the retry starts from the last finished step.', RUN),
         card('Build by asking', 'Describe what you want in Chat, and the flow gets built for you.',
              C('When a deal closes in HubSpot, add a row to Revenue and post it in #wins', 'Here is the flow I built.',
                built=[('HubSpot', 'Deal closed in HubSpot'), ('Google Sheets', 'Add a row to Revenue'), ('Slack', 'Post to #wins in Slack')])),
         card('Draft and publish', 'Publishing locks a version. Editing a live flow opens a new draft.',
              R('Versions', 'Live: v4', [('', 'v5 draft', 'Edited 2 min ago', 'Draft'), ('', 'v4', 'Published Monday', 'Live'), ('', 'v3', 'Published last week', '')])),
         card('Alerts when it fails', 'Failed steps retry on their own. If a run still fails, you get an alert.',
              A('Alerts', '1 new', [('Slack', 'Run #48,214 failed at "Charge in Stripe"', 'Card declined · retried twice')]))],
        [("When a run fails, how do we find out what happened?", "You get an alert, and you can open the run to see each step's input, output and the exact error. Then you can retry it from the step that failed."),
         ("Can other systems start a flow?", "Yes. Give them the flow's webhook link and any system that can send a request can start it."),
         ("Do I need to know how to code?", "No. Most flows are built by picking a trigger and adding steps. Code is there for the rare step that needs it."),
         ("Can I test before going live?", "Yes. Test each step on real data, then publish once you're happy with it.")],
        'Build your first flow today.', "Pick one job your team does by hand every week. Starting small helps, since a quick win makes the next flow easier."),
}


def team_page(slug, name, eye, h1, lede, show, pts, bento_h2, cards, faqs, cta_h2):
    return page(f'{name} teams', lede, eye, h1, lede, show, pts, bento_h2, cards, faqs, cta_h2,
                "Pick the one task your team repeats every week. It's usually the best place to start, since the time savings are easy to see.")


NO_CODE_FAQ = ("Do we need an engineer to build one?", "No. You connect a trigger to the steps you want, add an AI step or a branch, and publish. Chat can also build the first draft for you.")
OWN_KEY_FAQ = ("Can we use our own AI key?", "Yes. Add your own key for OpenAI, Anthropic or Gemini, and your provider bills you for what you use.")

NEW.update({
    '/solutions/marketing/': team_page('marketing', 'Marketing', 'For marketing teams', 'Launch campaigns without engineering.',
        "Connect your CRM, email tool, ads and content stack from 750+ apps. AI drafts copy and scores leads, and each lead goes to the right list and owner based on where it came from.",
        S('New lead', 'Live', [('Typeform', 'Form submitted', '0.03s'), ('OpenAI', 'Score by intent', '0.94s'), ('HubSpot', 'Add to "Webinar Q3" list', '0.30s'), ('Slack', 'Tell the owner', '0.11s')], live=True),
        [('Lead scoring', 'Score a lead by intent the moment the form is sent.'), ('Campaign reports', 'Collect spend and results from every channel on a schedule.'), ('AI actions', 'Summarize, sort and pull data out of text.')],
        'What a marketing flow can do.',
        [card('Lead scoring', 'Score a lead by intent the moment the form is submitted.', T('Leads', 'Today', [('Wren Labs', 'Hot', '87'), ('Piera', 'Warm', '61'), ('Halcyon Press', 'Cold', '22')])),
         card('Campaign reports', 'Collect spend and results from every channel on a schedule.', B('Sign-ups', '4,210', '+12%', [('Newsletter', '1,840'), ('LinkedIn', '1,120')])),
         card('AI actions', 'Summarize, sort and pull data out of any text.', C('Turn this blog post into three LinkedIn posts.', 'Here are three drafts, each under 200 words, ready for review in Notion.')),
         card('750+ apps', 'The ad, CRM, CMS and email tools already on your plan.', AP('Your stack', 'Connected', ['HubSpot', 'Mailchimp', 'WordPress', 'LinkedIn', 'Salesforce', 'Google Sheets'])),
         card('Lead routing', 'Send a lead down a different path by source, score or campaign.', T('Router', 'First match', [('Webinar', 'Owner', 'Ana'), ('Paid search', 'Owner', 'Jo'), ('Everything else', 'List', 'Nurture')])),
         card('Forms and chat', 'Add a form or chat page without building one.', F('Join the webinar', 'Hosted form', [('Work email', 'ana@verano.coffee'), ('Company size', '51-200')], 'Register'))],
        [NO_CODE_FAQ, ("What AI actions can we use?", "Ask AI, summarize, sort and pull data out of text, and run an agent, using the provider your admin sets up."), OWN_KEY_FAQ] + COMMON_FAQ[1:],
        'Launch your next campaign faster.'),

    '/solutions/sales/': team_page('sales', 'Sales', 'For sales teams', 'Keep your CRM up to date on its own.',
        "Connect the CRM your reps already use. Leads are scored and assigned by territory or deal size, follow-ups are drafted for a rep to send, and discounts above your limit go to a manager for approval.",
        C('Draft a follow-up for Ines after today\'s call.', "Hi Ines, thanks for the call. The Business plan looks like the right fit. I've held Thursday at 10:00 for the security review. Does that still work?", meta='Drafted by the follow-up agent'),
        [('Follow-ups drafted', 'An agent writes the follow-up and logs the call notes for a rep to review.'), ('Territory routing', 'Assign a deal by territory, size or stage in one flow.'), ('Discount approvals', 'A discount above your limit waits for a manager.')],
        'What runs around your pipeline.',
        [card('Draft the follow-up', 'An agent writes the follow-up and logs the call summary for a rep to review.', C('Summarize my call with Northaven.', 'They want 40 seats, need SSO answers, and plan to decide by Friday. I logged it on the deal.')),
         card('Deal tracking', 'Track deals and accounts in tables, with no database to set up.', T('Deals', '48 open', [('Northaven', 'Proposal', '$9,750'), ('Wren Labs', 'Demo', '$5,100'), ('Verano Coffee', 'Won', '$6,400')])),
         card('Your pipeline in your assistant', 'Turn on MCP tools so Claude or ChatGPT can look up deals.', U('Sales MCP', 'automations.virtuosobuild.com/mcp/sales', [('Salesforce', 'find_deal'), ('HubSpot', 'update_stage')])),
         card('Territory routing', 'Assign a deal by territory, size or stage in the same flow.', T('Router', 'First match', [('EMEA', 'Owner', 'Ines'), ('Over $10k', 'Owner', 'Sam'), ('Everything else', 'Queue', 'SDR')])),
         card('Discount approvals', 'A discount above your limit waits for a manager to approve it.', A('Waiting for you', '1 open', [('Salesforce', 'Approve a 22% discount for Northaven?', 'Limit is 15% · requested by Sam')])),
         card('Sales apps', 'The CRMs, calendars and email tools you already use.', AP('Your stack', 'Connected', ['Salesforce', 'HubSpot', 'Pipedrive', 'Calendly', 'Gmail', 'LinkedIn']))],
        [("Does this replace our CRM?", "No, it connects to it and handles the work around it: intake, scoring, routing and keeping records current."), ("What can an AI agent do for a sales team?", "Finish tasks for a rep, like drafting a follow-up email or summarizing a call, using the model your admin sets up."), ("Can we try it before rolling it out?", "Yes. The free trial needs no credit card, so one rep can try it first.")] + COMMON_FAQ[1:],
        'Give your reps more time to sell.'),

    '/solutions/support/': team_page('support', 'Customer support', 'For support teams', 'Route and answer tickets as they arrive.',
        "Connect your help desk and every ticket is read and routed when it arrives. A chat page handles questions with a known answer, and refunds or exceptions go to a person to decide.",
        C('We were charged twice on the March invoice. Can you refund the second one?', "I can see both charges on the 4 March invoice. I've asked the team to approve the refund, and you'll get an email as soon as it goes out.", meta='Support chat · waiting for approval'),
        [('Tickets read on arrival', 'Each new ticket is tagged and sent to the right queue.'), ('Answers to common questions', 'A chat page handles questions that have a known answer.'), ('A person decides the rest', 'Refunds and exceptions wait for someone on your team.')],
        'What happens before a person opens the ticket.',
        [card('A person decides', 'The flow pauses whenever someone needs to make the call.', APPROVAL),
         card('A chat page', 'Answer the common questions directly, and pass the rest on.', C('How do I change my billing email?', 'Go to Settings, then Billing, and edit the email at the top. Want me to send you a link?')),
         card('Ticket routing', 'Send a ticket to the right queue by topic, priority or account.', T('Router', 'First match', [('Billing', 'Queue', 'Finance'), ('Bug', 'Queue', 'Engineering'), ('Enterprise', 'Priority', 'High')])),
         card('Refund review', 'A refund goes out only after someone on your team approves it.', A('Refunds', '2 open', [('Stripe', 'Refund $180 to Wren Labs?', 'Asked by the triage agent · 2 min ago'), ('Stripe', 'Refund $64 to Piera?', 'Asked by the triage agent · 1 hr ago')])),
         card('Every ticket logged', 'Read any run step by step, and retry it if it failed.', RUN),
         card('AI triage', 'Sort and summarize a ticket from any step.', CODE('Triage result', 'Done', '{\n  "topic": "billing",\n  "priority": "high",\n  "summary": "Charged twice in March"\n}', live=True))],
        [("Will this run our whole support queue?", "It handles the routine parts: reading, tagging and routing. Anything you want a person to decide waits for them."), ("What if a ticket needs a real person?", "Add an approval step and the flow pauses there. Nothing reaches the customer until someone signs off."), ("Can the chat page reach our own systems?", "Yes. It runs a flow, so it can reach anything that flow can, including your help desk, CRM and tables.")] + COMMON_FAQ[1:],
        'Answer faster, starting this week.'),

    '/solutions/operations/': team_page('operations', 'Operations', 'For operations teams', 'Keep your systems in sync.',
        "Route each record to the right place and work through lists on a schedule. Build a set of steps once, and reuse it in every flow that needs it.",
        S('Nightly sync', 'Live', [('HubSpot', 'Find changed contacts', '0.80s'), ('Google Sheets', 'Update the master list', '0.41s'), ('mid', '214 rows matched'), ('Slack', 'Post the summary', '0.12s')], live=True),
        [('Systems in sync', 'Keep two tools matching each other without a nightly script.'), ('Weekly reporting', 'The weekly numbers are gathered and sent out on a schedule.'), ('Queue tracking', 'Track where each handoff stands, in tables.')],
        'What sits between one tool and the next.',
        [card('Systems in sync', 'Keep two tools matching each other without a nightly script.', T('Sync status', 'Today', [('HubSpot to Sheets', 'Synced', '214 rows'), ('Shopify to Airtable', 'Synced', '58 rows'), ('Stripe to Xero', 'Synced', '31 rows')])),
         card('Weekly reporting', 'The weekly numbers are gathered and sent out on a schedule.', B('Weekly runs', '128k', '+18%', [('Sales', '41k'), ('Support', '33k')])),
         card('Queue tracking', 'Track where each handoff stands, in tables.', T('Handoffs', '24 open', [('Vendor contract', 'Open', 'Legal'), ('New office setup', 'Open', 'IT'), ('Q3 budget', 'Done', 'Finance')])),
         card('Runs that pick up again', 'If a run is interrupted, it continues from the last finished step.', RUN),
         card('Reusable steps', 'Build a set of steps once and call it from any flow.', R('Shared flows', '6', [('', 'Notify the owner', 'Used in 14 flows', ''), ('', 'Look up a customer', 'Used in 9 flows', ''), ('', 'Log to the ops table', 'Used in 21 flows', '')])),
         card('Reporting tools', 'Pull numbers from your database, sheets and apps.', AP('Data sources', 'Connected', ['Postgres', 'MySQL', 'Google Sheets', 'Excel', 'Airtable', 'Stripe']))],
        [("Can I chain several tools in one flow?", "Yes. One flow can call as many apps as you need, in order or down separate branches, and reuse steps you built elsewhere."), ("What happens if a step fails partway through?", "You can open the run, see the error, and retry from the step that failed. Steps that fail also retry on their own first."), ("Can flows run on a schedule?", "Yes. Every hour, every morning, every Monday, or any schedule you like.")] + COMMON_FAQ[1:],
        'Spend less time on recurring work.'),

    '/solutions/finance/': team_page('finance', 'Finance', 'For finance teams', 'Approve payments, reconcile the books.',
        "Connect your accounting and payment tools to match transactions against the ledger. Payments go out only after the approver you choose signs off, and every run records what moved and who approved it.",
        A('Payment approvals', '2 open', [('QuickBooks', 'Pay $4,200 to Maple Studio?', 'Matched to PO-1183 · under Q3 budget'), ('Xero', 'Post the March accrual journal?', 'Prepared by the close flow · 1 hr ago')]),
        [('Payment approvals', 'A payment or journal entry waits for a second person to sign off.'), ('Reconciliation queue', 'Keep the queue in tables, with no database to set up.'), ('Scheduled close', 'The monthly close comes together on a schedule you set.')],
        'What you get at the end of the month.',
        [card('Payment approvals', 'A payment or journal entry waits for a second person to sign off.', A('Waiting for you', '1 open', [('QuickBooks', 'Pay $4,200 to Maple Studio?', 'Requested by the invoice agent · 5 min ago')])),
         card('Reconciliation queue', 'Keep the queue in tables, with no database to set up.', T('Reconcile', '31 left', [('Stripe payout 4,812', 'Matched', '$12,480'), ('Card charge AWS', 'Open', '$2,140'), ('Wire from Northaven', 'Matched', '$9,750')])),
         card('Scheduled close', 'The monthly close is put together on a schedule you set.', S('Month-end close', 'Last day, 18:00', [('Stripe', 'Pull payouts', '1.10s'), ('Xero', 'Pull the ledger', '0.92s'), ('Excel', 'Build the close sheet', '0.40s'), ('Gmail', 'Send to the controller', '0.20s')])),
         card('A record of each run', 'Every run keeps its inputs and outputs, so you can check it later.', RUN),
         card('Separate duties', 'Projects and roles decide who can build and who can approve.', RAD([('Builder', 'Builds and edits flows'), ('Approver', 'Signs off on payments'), ('Viewer', 'Read only')], title='Finance roles', right='3 roles', on=1)),
         card('Fully managed', 'We run it for you, with a private instance for larger teams.', R('Hosting', 'Fully managed', [('', 'VirtuosoBuild Cloud', 'Updates and backups handled', 'On'), ('', 'Private instance', 'Your own setup, on request', 'Ask')]))],
        [("Can we require sign-off before a payment goes out?", "Yes. Add an approval step and the flow pauses until the person you name approves it."), ("Is there a record of what happened?", "Yes. Every run saves each step's input and output, along with who approved it."), ("Will it ever pay something without asking?", "Only if you set it up that way. Most finance teams require approval for every payment step.")] + COMMON_FAQ[1:],
        'Close the month with less stress.'),

    '/solutions/hr/': team_page('hr', 'HR', 'For HR teams', 'Onboard and offboard on schedule.',
        "A form collects the new hire's details, then each account, introduction and check-in happens on its scheduled date. Offboarding runs the same steps in reverse, and both keep a record.",
        S('New hire: Sam Okafor', 'Starts Monday', [('Google Drive', 'Create accounts', 'Day 0'), ('Slack', 'Add to channels', 'Day 0'), ('Google Calendar', 'Book first-week check-in', 'Day 1'), ('Gmail', 'Send the welcome note', 'Day 1')]),
        [('Offboarding on time', 'Access is removed on the exact date someone leaves.'), ('Request routing', 'Time off, expenses and IT requests each go to the right person.'), ('Forms and surveys', 'Collect details for onboarding, offboarding or feedback.')],
        'What runs between the offer and the last day.',
        [card('Offboarding', 'Access is removed on the exact date the person leaves.', T('Leaving this month', '3 people', [('Ari Bloom', 'Done', 'Mar 4'), ('Milo Tran', 'Open', 'Mar 18'), ('Dana Rowe', 'Open', 'Mar 29')])),
         card('Request routing', 'Time off, expenses and IT requests each go to the right person.', T('Router', 'First match', [('Time off', 'Goes to', 'Manager'), ('Expense', 'Goes to', 'Finance'), ('Laptop', 'Goes to', 'IT')])),
         card('Forms and surveys', 'Collect details for onboarding, offboarding or feedback.', F('New hire details', 'Hosted form', [('Full name', 'Sam Okafor'), ('Start date', 'Monday, March 9'), ('Team', 'Support')])),
         card('Manager sign-off', 'The flow waits until the right manager approves.', A('Waiting for you', '1 open', [('Slack', 'Approve 3 days off for Sam?', 'March 20 to 22 · asked 10 min ago')])),
         card('One place to ask', 'Give your team a single form or chat page for common requests.', C('How many vacation days do I have left?', "You have 11 days left this year. Want me to start a time-off request?")),
         card('Handled carefully', 'App logins are encrypted and never shown in plain text.', R('Connections', 'Encrypted', [('Google Drive', 'Google Workspace', 'hr/workspace', '••••2a91'), ('Slack', 'Slack', 'hr/slack', '••••77c0')], live=True))],
        [("Can this handle private employee data?", "Yes. Put HR flows in their own project so only the people you choose can see them, and every app login is encrypted."), ("What if a step needs a manager's sign-off?", "Add an approval step and the flow pauses there until that manager approves it."), ("Can people ask questions without a ticket?", "Yes. A chat page can answer common questions from your handbook and start requests for them.")] + COMMON_FAQ[1:],
        'Make every first day a good one.'),

    '/solutions/engineering/': team_page('engineering', 'Engineering', 'For engineering teams', 'Automate with code where you need it.',
        "Use a TypeScript step for anything the integrations don't cover. Publish flows as MCP tools your agents and editor can call, and use the HTTP step to reach any API.",
        CODE('Code step', 'TypeScript', """export const code = async ({ repo, token }) => {
  const res = await fetch(
    `https://api.github.com/repos/${repo}/pulls`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  const pulls = await res.json()
  return pulls.filter((p) => p.draft === false)
}"""),
        [('Code where it helps', 'Write TypeScript in the one step that needs it.'), ('Flows as MCP tools', 'Your agents and editor can call the flows you publish.'), ('Any API', 'Reach any REST or GraphQL endpoint with the HTTP step.')],
        'What you can extend it with.',
        [card('Flows as MCP tools', 'Publish them on your MCP server for agents and editors to call.', U('Engineering MCP', 'automations.virtuosobuild.com/mcp/eng', [('GitHub', 'open_issue'), ('Linear', 'create_ticket'), ('Slack', 'page_on_call')])),
         card('Code steps', 'Write TypeScript in any step, and keep the rest visual for everyone else.', CODE_STEP),
         card('HTTP step', 'Call any REST or GraphQL endpoint, with sign-in and paging handled.', CODE('HTTP request', 'POST', 'POST https://api.internal.dev/deploys\nAuthorization: Bearer ••••\n\n{ "service": "billing", "env": "prod" }')),
         card('Loops and branches', 'Work through a list or split on a condition in the same flow.', T('Router', 'First match', [('Sev 1', 'Page', 'On-call'), ('Sev 2', 'Ticket', 'Linear'), ('Everything else', 'Log', 'Table')])),
         card('Approvals before production', 'Anything that touches production can wait for a person to approve.', A('Waiting for you', '1 open', [('GitHub', 'Roll back billing to v1.42?', 'Error rate up 4x since the last deploy')])),
         card('Runs you can debug', 'Read each step\'s input and output, and retry from where it failed.', RUN)],
        [("Can we write code when we need to?", "Yes. Add a TypeScript code step anywhere in a flow, and keep the rest visual so others can follow it."), ("Can our agents call flows we build?", "Yes. Turn them on as tools in your project's MCP server, and any MCP app can call them."), ("Can we reach internal APIs?", "Yes. The HTTP step and code steps can call any API your flow can reach.")] + COMMON_FAQ[1:],
        'Simplify how your systems connect.'),

    '/solutions/it/': team_page('it', 'IT', 'For IT teams', 'Access on and off, on time.',
        "Give and remove access the same way every time. Scope who can build and run by role and project, keep app logins encrypted, and keep a record of every change.",
        RAD([('Admin', 'Everything, including billing'), ('Editor', 'Build and publish flows'), ('Viewer', 'Read only')], person=('SO', 'Sam Okafor', 'sam@example.com')),
        [('Roles and projects', 'Admin, Editor and Viewer, scoped to each project.'), ('Encrypted logins', 'App keys are encrypted and never shown in plain text.'), ('A record of every run', 'Each step\'s input and output is saved so you can check it later.')],
        'What you control, and how.',
        [card('Roles and projects', 'Admin, Editor and Viewer, scoped to each project.', R('Projects', '5 projects', [('S', 'Sales', '12 members', '48 flows'), ('F', 'Finance', '6 members', '31 flows'), ('I', 'IT', '4 members', '19 flows')])),
         card('Access requests', 'Each request goes to the right approver before anything changes.', A('Waiting for you', '1 open', [('Microsoft Teams', 'Give Sam access to the Finance project?', 'Requested by Sam · approved by manager')])),
         card('Access removal', 'Accounts close on the day someone leaves, with each step logged.', S('Offboarding: Ari Bloom', 'Done', [('Google Drive', 'Suspend account', '0.40s'), ('Slack', 'Deactivate user', '0.22s'), ('Jira', 'Reassign tickets', '0.61s')])),
         card('Encrypted connections', 'App logins are encrypted when stored and never shown back.', CODE('Connection', 'Encrypted', '{\n  "app": "salesforce",\n  "name": "Salesforce prod",\n  "status": "ACTIVE",\n  "value": "[encrypted]"\n}', live=True)),
         card('Run history', 'See every run, step by step, with what went in and came out.', RUN),
         card('Fully managed', 'We run it, so there are no servers for your team to patch.', R('Hosting', 'Fully managed', [('', 'VirtuosoBuild Cloud', 'Updates and backups handled', 'On'), ('', 'Private instance', 'Your own setup, on request', 'Ask')]))],
        [("Where do app logins live?", "They're encrypted when stored and only used inside the step that needs them. They're never shown in the interface or returned by the API."), ("Can we keep teams apart?", "Yes. Each team works in its own project, and roles decide who can build, run or only view."), ("Do we need to run servers?", "No. VirtuosoBuild is fully managed. Larger teams can ask about a private instance.")] + COMMON_FAQ[1:],
        'Clear the request queue.'),

    '/solutions/internal-tools/': team_page('internal-tools', 'Internal tools', 'For internal tools', 'Build internal tools in an afternoon.',
        "A form or chat page gives you the interface, tables hold the data, and a code step covers logic that's specific to you. Publish it and your team gets a link, and your agents get an MCP tool.",
        F('Equipment request', 'Hosted form', [('Your name', 'Dana Rowe'), ('What do you need?', '27-inch monitor'), ('Why?', 'Second screen for design reviews')], 'Send request'),
        [('Forms and chat', 'An interface for structured input, or for questions in plain words.'), ('Code step', 'TypeScript for the parts specific to your team.'), ('Ready for agents', 'Turn it on as an MCP tool for your agents.')],
        'What an internal tool needs, already built.',
        [card('Forms and chat', 'An interface for structured input, or for questions in plain words.', F('Expense claim', 'Hosted form', [('Amount', '$84.20'), ('Category', 'Team lunch')])),
         card('Code step', 'TypeScript for the parts specific to your team.', CODE_STEP),
         card('Available to agents', 'Turn it on as a tool in your MCP server.', U('Tools MCP', 'automations.virtuosobuild.com/mcp/tools', [('Airtable', 'request_equipment'), ('Slack', 'notify_it')])),
         card('Who can use it', 'Projects and roles decide who can open it and who can edit it.', ROLES),
         card('Approval queues', 'Route each request to the right person and track the answer.', APPROVAL),
         card('Every use logged', 'Read any run step by step, and retry it if it failed.', RUN)],
        [("Does this replace a development team?", "It's a quick way to build small internal apps: a form, a table and a flow, with nothing to set up. For bigger custom software, it works alongside your stack."), ("Do non-engineers need help building these?", "Usually not. Most tools are built by connecting a trigger to steps, and Chat can set up the first draft."), ("Where does the data live?", "In Tables inside your project, so only the people in that project can see it.")] + COMMON_FAQ[1:],
        'Build the tool your team keeps asking for.'),

    '/enterprise/ai-governance/': {
        'title': 'AI governance',
        'desc': 'Decide who can build, what AI can reach, and what needs a yes. Every action is recorded.',
        'blocks': [
            {'type': 'hero', 'eye': 'AI governance', 'h1': 'Move quickly, with the right controls.',
             'lede': "Decide who can build, what each agent can reach, and which steps need approval. Every run is recorded, so you can always see what happened.",
             'cta': 'Talk to sales', 'cta_href': '/contact/', 'second': ('Start free trial', 'https://automations.virtuosobuild.com/sign-up'), 'ticks': ['Your own AI keys', 'Approval gates', 'Full run history']},
            {'type': 'show', 'mock': APPROVAL},
            {'type': 'points', 'items': [('Use the models you pay for', 'Add your OpenAI, Anthropic or Gemini key once, then choose the models each team uses.'),
                                         ('Grant one action, not the whole app', 'Pick the exact tools an agent can call, and lock the inputs it must not change.'),
                                         ('Choose which steps need approval', 'Mark the steps that need sign-off. Everything else runs without pausing.')]},
            {'type': 'steps', 'h2': 'Start with one team. Grow to the whole company.',
             'lede': "You don't need a big launch. Most companies grow from one team to many over a few weeks.",
             'items': [('Adopt', 'Give one team a project of its own, with only the apps you approve.', '1', 'pilot team'),
                       ('Expand', 'Add the next team as its own project. People only see the projects they belong to.', 'All', 'teams on one platform'),
                       ('Control', 'Teams build and run their own flows, while app logins stay with admins.', '3', 'simple roles')]},
            {'type': 'bento', 'sunk': True, 'h2': 'Ship with confidence.', 'items': [
                card('Scoped tool access', 'An agent reaches only the tools you grant it, never the whole app.', R('Agent tools', '3 of 40', [('Stripe', 'create_refund', 'Up to $500', 'On'), ('Zendesk', 'reply_ticket', 'Drafts only', 'On'), ('Stripe', 'delete_customer', 'Not allowed', 'Off')])),
                card('Approval gates', 'An agent stops before anything that writes and waits for a person.', APPROVAL),
                card('Keys in one place', 'Provider keys are added once by an admin. Builders pick a model, never a key.', AP('AI providers', '3 of 4', ['OpenAI', 'Claude', 'Gemini', 'Perplexity', 'OpenAI', 'Claude'])),
                card('Every run on record', 'Tool calls and their inputs and outputs are kept, so a review reads the real run.', RUN),
                card('See what runs', 'Track which teams build and what really runs.', B('Runs', '128k', '+18%', [('Sales', '41k'), ('Support', '33k')])),
                card('Roles per project', 'Each person gets a role in each project they belong to.', ROLES),
            ]},
            {'type': 'faq', 'h2': 'Common questions.', 'items': [
                ("Can we stop an agent from doing something risky?", "Yes. Only grant the tools it needs, lock the inputs that must not change, and require approval for anything that writes."),
                ("Who holds the AI keys?", "Admins add provider keys once. Builders choose a model but never see the key."),
                ("Do you train models on our data?", "No. You bring your own AI keys, and your data only goes to the providers you choose."),
            ]},
            {'type': 'cta', 'h2': "Let's plan your rollout.", 'lede': "Tell us which teams you'd like to start with, and we'll help you map out the first few weeks."},
        ],
    },

    '/enterprise/security/': {
        'title': 'Security',
        'desc': 'An agent can work in your apps without ever holding a login. App keys are encrypted, runs are recorded, and teams stay separate.',
        'blocks': [
            {'type': 'hero', 'eye': 'Security', 'h1': 'Security for agents that work in your systems.',
             'lede': "An agent can work in your apps without ever seeing a login. App keys are encrypted, every run is on the record, and each team's work stays in its own project.",
             'cta': 'Talk to sales', 'cta_href': '/contact/', 'second': ('Start free trial', 'https://automations.virtuosobuild.com/sign-up'), 'ticks': ['Encrypted connections', 'Private projects', 'Run history']},
            {'type': 'show', 'mock': CODE('Connection', 'Encrypted', '{\n  "app": "salesforce",\n  "displayName": "Salesforce prod",\n  "status": "ACTIVE",\n  "value": "[encrypted]"\n}', live=True)},
            {'type': 'points', 'items': [('No one can read a login', 'An agent names a connection and the key is used inside the step, never shown.'),
                                         ('Runs are recorded', 'Every step keeps its input and output, so you can check what happened.'),
                                         ('Teams stay apart', "Each team works in its own project and can't see another team's data.")]},
            {'type': 'bento', 'h2': 'Built to pass a careful review.', 'items': [
                card('What we keep', 'Your flows, runs, tables and connections, and nothing more.', R('Stored data', 'Yours', [('', 'Flows and runs', 'For history and retries', ''), ('', 'Tables', 'Until you delete them', ''), ('', 'Connections', 'Encrypted', '')])),
                card('Always encrypted', 'Keys are encrypted on disk, and traffic is encrypted in transit.', R('Connections', 'Encrypted', [('Stripe', 'Stripe', 'prod/stripe', '••••8f21'), ('HubSpot', 'HubSpot', 'sales/hubspot', '••••4b0c'), ('Postgres', 'Postgres', 'data/warehouse', '••••1d55')], live=True)),
                card('Never training data', 'Your flows, runs and prompts never train a model, ours or anyone else\'s.', AP('Your AI keys', 'You choose', ['OpenAI', 'Claude', 'Gemini', 'Perplexity', 'OpenAI', 'Claude'])),
                card('A record of every run', 'Each step is saved with what went in and what came out.', RUN),
                card('Approvals on risky steps', 'Steps that move money or affect customers can wait for approval.', APPROVAL),
                card('Roles and projects', 'Choose who builds, who runs and who can only view.', ROLES),
            ]},
            {'type': 'faq', 'h2': 'Where a review usually starts.', 'items': [
                ("Can an agent or a builder read an app login?", "No. An agent refers to a connection by name, and the key is used inside the step as it runs. It's never shown in the interface or returned by the API."),
                ("Do you train models on our data?", "No. Your flows, runs and prompts are never used to train a model. You bring your own AI keys and choose the providers."),
                ("Where is our data stored?", "In our managed cloud. Larger teams can ask about a private instance set up just for them."),
                ("Will you fill in our security questionnaire?", "Yes. Send it to hello@virtuosobuild.com and we'll work through it with you."),
            ]},
            {'type': 'cta', 'h2': 'Have a security question?', 'lede': "We're happy to walk your security team through how everything works. Reach out and we'll set up a call."},
        ],
    },
})

PAGES.update(NEW)
