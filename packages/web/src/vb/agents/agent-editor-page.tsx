import { t } from 'i18next';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api';

import { vbLibraryHooks } from '../library/library-api';

import { AgentToolPicker } from './agent-tool-picker';
import {
  AGENT_LIMITS,
  AgentInput,
  AgentOutputField,
  vbAgentsHooks,
} from './agents-api';

export function VbAgentEditorPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const {
    data: existing,
    isLoadingError,
    refetch,
  } = vbAgentsHooks.useAgent(agentId);
  if (agentId === undefined) {
    return (
      <AgentEditorForm key="new" agentId={undefined} initial={EMPTY_AGENT} />
    );
  }
  if (isLoadingError) {
    return <DataFetchErrorState entity={t('agent')} onRetry={refetch} />;
  }
  if (existing === undefined) {
    return null;
  }
  return (
    <AgentEditorForm
      key={existing.id}
      agentId={agentId}
      initial={{
        name: existing.name,
        description: existing.description,
        instructions: existing.instructions,
        tier: existing.tier,
        tools: existing.tools,
        outputFields: existing.outputFields,
        maxSteps: existing.maxSteps,
        searchesLibrary: existing.searchesLibrary,
      }}
    />
  );
}

function AgentEditorForm({
  agentId,
  initial,
}: {
  agentId: string | undefined;
  initial: AgentInput;
}) {
  const navigate = useNavigate();
  const save = vbAgentsHooks.useSave(agentId);
  const libraryEnabled = vbLibraryHooks.useEnabled();
  const [form, setForm] = useState<AgentInput>(initial);

  const update = (patch: Partial<AgentInput>) =>
    setForm((current) => ({ ...current, ...patch }));
  const submit = async () => {
    const saved = await save.mutateAsync({
      ...form,
      outputFields: form.outputFields.filter(
        (field) => field.name.trim().length > 0,
      ),
    });
    navigate(`/agents/${saved.id}`);
  };
  const errorMessage = save.isError ? saveErrorText(save.error) : null;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-6 py-10">
      <h1 className="text-2xl font-semibold">
        {agentId === undefined ? t('New agent') : t('Edit agent')}
      </h1>
      <Field label={t('Name')}>
        <Input
          value={form.name}
          maxLength={100}
          onChange={(event) => update({ name: event.target.value })}
        />
      </Field>
      <Field label={t('Description')}>
        <Textarea
          value={form.description}
          maxLength={500}
          onChange={(event) => update({ description: event.target.value })}
        />
      </Field>
      <Field
        label={t('Instructions')}
        hint={t('Tell the agent how to work, what to check and when to stop.')}
      >
        <Textarea
          className="min-h-40"
          value={form.instructions}
          onChange={(event) => update({ instructions: event.target.value })}
        />
      </Field>
      <Field
        label={t('Model')}
        hint={
          form.tier === 'smart'
            ? t(
                'Smart needs a paid plan. On Free, runs with Smart are refused.',
              )
            : undefined
        }
      >
        <Select
          value={form.tier}
          onValueChange={(tier) =>
            update({ tier: tier === 'smart' ? 'smart' : 'fast' })
          }
        >
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="fast">{t('Fast')}</SelectItem>
            <SelectItem value="smart">{t('Smart')}</SelectItem>
          </SelectContent>
        </Select>
      </Field>
      <Field
        label={t('Tools')}
        hint={t(
          'Pick the actions this agent may use. Connections must be set.',
        )}
      >
        <AgentToolPicker
          tools={form.tools}
          onChange={(tools) => update({ tools })}
        />
      </Field>
      {libraryEnabled && (
        <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="searches-library">{t('Search Knowledge')}</Label>
            <p className="text-xs text-gray-11">
              {t('The agent may look things up in your websites and files.')}
            </p>
          </div>
          <Switch
            id="searches-library"
            checked={form.searchesLibrary}
            onCheckedChange={(searchesLibrary) => update({ searchesLibrary })}
          />
        </div>
      )}
      <Field
        label={t('Output fields')}
        hint={t(
          'The agent fills these in when it finishes. Leave empty for a text answer.',
        )}
      >
        <OutputFields
          fields={form.outputFields}
          onChange={(outputFields) => update({ outputFields })}
        />
      </Field>
      <Field label={t('Max steps')}>
        <Input
          type="number"
          className="w-32"
          min={1}
          max={AGENT_LIMITS.maxSteps}
          value={form.maxSteps}
          onChange={(event) =>
            update({ maxSteps: clampSteps(Number(event.target.value)) })
          }
        />
      </Field>
      {errorMessage !== null && (
        <p className="text-sm text-danger-11">{errorMessage}</p>
      )}
      <div className="flex gap-2">
        <Button
          disabled={form.name.trim().length === 0 || save.isPending}
          onClick={submit}
        >
          {t('Save agent')}
        </Button>
        <Button variant="outline" onClick={() => navigate(-1)}>
          {t('Cancel')}
        </Button>
      </div>
    </div>
  );
}

function OutputFields({
  fields,
  onChange,
}: {
  fields: AgentOutputField[];
  onChange: (fields: AgentOutputField[]) => void;
}) {
  const setField = (index: number, patch: Partial<AgentOutputField>) =>
    onChange(
      fields.map((field, position) =>
        position === index ? { ...field, ...patch } : field,
      ),
    );
  return (
    <div className="flex flex-col gap-2">
      {fields.map((field, index) => (
        <div
          key={index}
          className="grid grid-cols-[180px_1fr_120px_auto] items-center gap-2"
        >
          <Input
            placeholder={t('Name')}
            value={field.name}
            onChange={(event) =>
              setField(index, {
                name: event.target.value.replace(INVALID_FIELD_CHARS, '_'),
              })
            }
          />
          <Input
            placeholder={t('Description')}
            value={field.description}
            onChange={(event) =>
              setField(index, { description: event.target.value })
            }
          />
          <Select
            value={field.type}
            onValueChange={(type) =>
              setField(index, {
                type:
                  FIELD_TYPES.find((candidate) => candidate === type) ?? 'text',
              })
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="text">{t('Text')}</SelectItem>
              <SelectItem value="number">{t('Number')}</SelectItem>
              <SelectItem value="boolean">{t('Yes or no')}</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon"
            onClick={() =>
              onChange(fields.filter((_, position) => position !== index))
            }
            aria-label={t('Remove field')}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      {fields.length < AGENT_LIMITS.maxOutputFields && (
        <Button
          variant="outline"
          className="w-fit"
          onClick={() =>
            onChange([...fields, { name: '', description: '', type: 'text' }])
          }
        >
          <Plus className="size-4" />
          {t('Add field')}
        </Button>
      )}
    </div>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label>{label}</Label>
      {children}
      {hint !== undefined && <p className="text-xs text-gray-11">{hint}</p>}
    </div>
  );
}

function clampSteps(value: number): number {
  if (!Number.isFinite(value)) {
    return AGENT_LIMITS.defaultMaxSteps;
  }
  return Math.min(AGENT_LIMITS.maxSteps, Math.max(1, Math.round(value)));
}

function saveErrorText(error: unknown): string {
  if (api.isError(error) && error.response?.status === PAYMENT_REQUIRED) {
    return t(
      'Your plan has no agents left. Upgrade in VirtuosoBuild to add more.',
    );
  }
  return t('Could not save the agent. Try again.');
}

const PAYMENT_REQUIRED = 402;
const FIELD_TYPES: AgentOutputField['type'][] = ['text', 'number', 'boolean'];
const INVALID_FIELD_CHARS = /[^a-zA-Z0-9_]/g;
const EMPTY_AGENT: AgentInput = {
  name: '',
  description: '',
  instructions: '',
  tier: 'fast',
  tools: [],
  outputFields: [],
  maxSteps: AGENT_LIMITS.defaultMaxSteps,
  searchesLibrary: true,
};
