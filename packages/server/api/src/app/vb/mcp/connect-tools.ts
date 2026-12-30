import { FlowStatus, McpToolDefinition } from '@activepieces/shared'

const READS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
const READS_APPS = { ...READS, openWorldHint: true }
const CREATES = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
const CHANGES = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
const DELETES = { ...CHANGES, idempotentHint: false }

export const CONNECT_TOOLS: ConnectTool[] = [
    {
        source: 'ap_list_flows',
        name: 'list_automations',
        title: 'List automations',
        description: 'Lists the automations in the connected VirtuosoBuild project, with their status and trigger. Automations are also called flows.',
        annotations: READS,
    },
    {
        source: 'ap_flow_structure',
        name: 'get_automation',
        title: 'Get automation details',
        description: 'Returns the steps of one automation, which steps still need settings, and where new steps can go.',
        annotations: READS,
    },
    {
        source: 'ap_read_step_settings',
        name: 'get_step_settings',
        title: 'Get step settings',
        description: 'Returns the full settings of one step in an automation.',
        annotations: READS,
    },
    {
        source: 'ap_validate_flow',
        name: 'check_automation',
        title: 'Check an automation',
        description: 'Checks an automation for missing or invalid settings and lists the problems. It does not run the automation or change it.',
        annotations: READS,
    },
    {
        source: 'ap_list_runs',
        name: 'list_runs',
        title: 'List automation runs',
        description: 'Lists recent automation runs with their status, times and the step that failed, if any.',
        annotations: READS,
    },
    {
        source: 'ap_get_run',
        name: 'get_run',
        title: 'Get run details',
        description: 'Returns the result of one automation run, with the output, errors and duration of each step.',
        annotations: READS,
    },
    {
        source: 'ap_research_pieces',
        name: 'find_apps',
        title: 'Find apps',
        description: 'Searches the apps VirtuosoBuild can work with and returns their triggers and actions. Apps are also called pieces.',
        annotations: READS,
    },
    {
        source: 'ap_get_piece_props',
        name: 'get_app_fields',
        title: 'Get app fields',
        description: 'Returns the input fields and output fields of one or more app triggers or actions.',
        annotations: READS_APPS,
    },
    {
        source: 'ap_resolve_property_options',
        name: 'list_field_options',
        title: 'List field options',
        description: 'Lists the choices for one dropdown field, such as the channels in a connected Slack account.',
        annotations: READS_APPS,
    },
    {
        source: 'ap_resolve_property_chain',
        name: 'list_linked_field_options',
        title: 'List linked field options',
        description: 'Lists the choices for dropdown fields that depend on each other, such as a spreadsheet, then its sheets, then its columns.',
        annotations: READS_APPS,
    },
    {
        source: 'ap_list_connections',
        name: 'list_connected_apps',
        title: 'List connected apps',
        description: 'Lists the app logins saved in the project, with their name, app and status. Passwords and keys are never returned.',
        annotations: READS,
    },
    {
        source: 'ap_list_ai_models',
        name: 'list_ai_models',
        title: 'List AI models',
        description: 'Lists the AI models that AI steps in an automation can use.',
        annotations: READS,
    },
    {
        source: 'ap_setup_guide',
        name: 'get_setup_steps',
        title: 'Get setup steps',
        description: 'Returns the steps a person follows in VirtuosoBuild to connect an app or add an AI provider.',
        annotations: READS,
    },
    {
        source: 'ap_list_tables',
        name: 'list_tables',
        title: 'List tables',
        description: 'Lists the VirtuosoBuild tables in the project, with their fields and number of records.',
        annotations: READS,
    },
    {
        source: 'ap_find_records',
        name: 'find_table_records',
        title: 'Find table records',
        description: 'Returns records from a VirtuosoBuild table, with optional filters.',
        annotations: READS,
    },
    {
        source: 'ap_build_flow',
        name: 'build_automation',
        title: 'Build an automation draft',
        description: 'Creates a new automation as a draft that is switched off, with a trigger and its steps. Nothing runs until a person reviews the draft and publishes it in VirtuosoBuild. Steps run in order unless they are placed inside a loop or a branch. A later step reads earlier data as {{step_1[\'output\'].field}} or {{trigger[\'output\'].field}}.',
        annotations: CREATES,
    },
    {
        source: 'ap_add_step',
        name: 'add_step',
        title: 'Add a step',
        description: 'Adds one step to the draft of an automation. A published automation keeps running its published version until a person publishes the draft.',
        annotations: { ...CHANGES, idempotentHint: false },
    },
    {
        source: 'ap_update_step',
        name: 'update_step',
        title: 'Update a step',
        description: 'Changes the settings of one step in the draft of an automation. Only the settings that are passed change.',
        annotations: CHANGES,
    },
    {
        source: 'ap_update_trigger',
        name: 'update_trigger',
        title: 'Update a trigger',
        description: 'Sets or changes what starts an automation, in its draft.',
        annotations: CHANGES,
    },
    {
        source: 'ap_delete_step',
        name: 'delete_step',
        title: 'Delete a step',
        description: 'Deletes one step from the draft of an automation.',
        annotations: DELETES,
    },
    {
        source: 'ap_change_flow_status',
        name: 'turn_off_automation',
        title: 'Turn off an automation',
        description: 'Turns off a running automation, so its trigger no longer starts it. A person can turn it on again in VirtuosoBuild.',
        annotations: CHANGES,
        fixedArgs: { status: FlowStatus.DISABLED },
    },
    {
        source: 'ap_create_table',
        name: 'create_table',
        title: 'Create a table',
        description: 'Creates a new VirtuosoBuild table with the given fields. Field types are TEXT, NUMBER, DATE, DATETIME and STATIC_DROPDOWN. Dates use ISO 8601 in UTC.',
        annotations: CREATES,
    },
    {
        source: 'ap_insert_records',
        name: 'add_table_records',
        title: 'Add table records',
        description: 'Adds up to 50 new records to a VirtuosoBuild table.',
        annotations: CREATES,
    },
    {
        source: 'ap_update_record',
        name: 'update_table_record',
        title: 'Update a table record',
        description: 'Changes the given fields of one record in a VirtuosoBuild table.',
        annotations: CHANGES,
    },
    {
        source: 'ap_delete_records',
        name: 'delete_table_records',
        title: 'Delete table records',
        description: 'Permanently deletes records from a VirtuosoBuild table.',
        annotations: DELETES,
    },
]

const IN_APP_WORDS: Record<string, string> = {
    ap_test_flow: 'the Test Flow button in VirtuosoBuild',
    ap_test_step: 'the Test Flow button in VirtuosoBuild',
    ap_lock_and_publish: 'the Publish button in VirtuosoBuild',
    ap_apply_flow_operations: 'update_step',
    ap_validate_step_config: 'check_automation',
    ap_read_step_code: 'get_step_settings',
    ap_search_actions: 'find_apps',
    ap_search_triggers: 'find_apps',
    ap_create_flow: 'build_automation',
    ap_execute_action: 'build_automation',
}
const PUBLIC_WORDS: Record<string, string> = {
    ...IN_APP_WORDS,
    ...Object.fromEntries(CONNECT_TOOLS.map(({ source, name }) => [source, name])),
}
const OTHER_TOOL = 'the VirtuosoBuild app'
const INTERNAL_NAME = /\bap_[a-z]+(?:_[a-z]+)*\b/g

export const connectWords = {
    publicText({ text, internalNames }: { text: string, internalNames: Set<string> }): string {
        return text.replace(INTERNAL_NAME, (name) => PUBLIC_WORDS[name] ?? (internalNames.has(name) ? OTHER_TOOL : name))
    },
}

export type ConnectTool = {
    source: string
    name: string
    title: string
    description: string
    annotations: Required<NonNullable<McpToolDefinition['annotations']>>
    fixedArgs?: Record<string, unknown>
}
