import { PropertyType } from '@activepieces/pieces-framework';
import { t } from 'i18next';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { appConnectionsQueries } from '@/features/connections/hooks/app-connections-hooks';
import { PieceIconWithPieceName } from '@/features/pieces/components/piece-icon-from-name';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { authenticationSession } from '@/lib/authentication-session';

import { vbApprovalsHooks } from '../approvals/approvals-api';

import { AgentToolRulePicker } from './agent-tool-rule-picker';
import { AgentTool } from './agents-api';

export function AgentToolPicker({
  tools,
  onChange,
}: {
  tools: AgentTool[];
  onChange: (tools: AgentTool[]) => void;
}) {
  const [pieceName, setPieceName] = useState<string | undefined>(undefined);
  const { pieces } = piecesHooks.usePieces({});
  const { pieceModel } = piecesHooks.usePiece({
    name: pieceName ?? '',
    enabled: pieceName !== undefined,
  });
  const actions = Object.values(pieceModel?.actions ?? {});

  const addTool = (actionName: string) => {
    if (pieceModel === undefined) {
      return;
    }
    onChange([
      ...tools,
      {
        pieceName: pieceModel.name,
        pieceVersion: pieceModel.version,
        actionName,
        fixed: {},
        rule: isReadAction(pieceModel.actions[actionName]?.classification)
          ? 'auto'
          : 'ask',
      },
    ]);
    setPieceName(undefined);
  };

  return (
    <div className="flex flex-col gap-3">
      {tools.map((tool, index) => (
        <ToolCard
          key={`${tool.pieceName}-${tool.actionName}-${index}`}
          tool={tool}
          onChange={(next) =>
            onChange(
              tools.map((current, position) =>
                position === index ? next : current,
              ),
            )
          }
          onRemove={() =>
            onChange(tools.filter((_, position) => position !== index))
          }
        />
      ))}
      <div className="flex flex-wrap gap-2">
        <Select value={pieceName ?? ''} onValueChange={setPieceName}>
          <SelectTrigger className="w-56">
            <SelectValue placeholder={t('Pick an app')} />
          </SelectTrigger>
          <SelectContent>
            {(pieces ?? []).map((piece) => (
              <SelectItem key={piece.name} value={piece.name}>
                {piece.displayName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {pieceModel !== undefined && (
          <Select value="" onValueChange={addTool}>
            <SelectTrigger className="w-72">
              <SelectValue placeholder={t('Pick an action')} />
            </SelectTrigger>
            <SelectContent>
              {actions.map((action) => (
                <SelectItem key={action.name} value={action.name}>
                  <span className="flex items-center gap-2">
                    {action.displayName}
                    <Badge variant="outline">
                      {t(
                        isReadAction(action.classification)
                          ? 'Reads'
                          : 'Writes',
                      )}
                    </Badge>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );
}

function ToolCard({
  tool,
  onChange,
  onRemove,
}: {
  tool: AgentTool;
  onChange: (tool: AgentTool) => void;
  onRemove: () => void;
}) {
  const { pieceModel } = piecesHooks.usePiece({
    name: tool.pieceName,
    version: tool.pieceVersion,
  });
  const rulesOn = vbApprovalsHooks.useEnabled();
  const action = pieceModel?.actions[tool.actionName];
  const actionProps = Object.entries(action?.props ?? {}).filter(
    ([, prop]) => !HIDDEN_PROPS.has(prop.type),
  );
  const needsConnection =
    pieceModel?.auth !== undefined &&
    pieceModel?.auth !== null &&
    action?.requireAuth !== false;

  const setFixed = (name: string, value: unknown) =>
    onChange({ ...tool, fixed: { ...tool.fixed, [name]: value } });
  const letAgentDecide = (name: string) => {
    const { [name]: _removed, ...rest } = tool.fixed;
    onChange({ ...tool, fixed: rest });
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-center gap-2">
        <PieceIconWithPieceName
          pieceName={tool.pieceName}
          size="sm"
          border={false}
        />
        <span className="text-sm font-medium">
          {action?.displayName ?? tool.actionName}
        </span>
        <Badge variant="outline">
          {t(isReadAction(action?.classification) ? 'Reads' : 'Writes')}
        </Badge>
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto"
          onClick={onRemove}
          aria-label={t('Remove tool')}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
      {rulesOn && action !== undefined && (
        <AgentToolRulePicker
          rule={tool.rule}
          actionName={action.name}
          classification={action.classification}
          onChange={(rule) => onChange({ ...tool, rule })}
        />
      )}
      {needsConnection && (
        <ConnectionSelect
          pieceName={tool.pieceName}
          value={connectionIdOf(tool.fixed['auth'])}
          onChange={(externalId) =>
            setFixed('auth', `{{connections['${externalId}']}}`)
          }
        />
      )}
      {actionProps.map(([name, prop]) => {
        const isFixed = name in tool.fixed;
        return (
          <div
            key={name}
            className="grid grid-cols-[160px_200px_1fr] items-center gap-3"
          >
            <span className="truncate text-sm">{prop.displayName}</span>
            <Select
              value={isFixed ? 'set' : 'agent'}
              onValueChange={(mode) =>
                mode === 'set' ? setFixed(name, '') : letAgentDecide(name)
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="agent">
                  {t('Let the agent decide')}
                </SelectItem>
                <SelectItem value="set">{t('Set a value')}</SelectItem>
              </SelectContent>
            </Select>
            {isFixed && (
              <Input
                value={String(tool.fixed[name] ?? '')}
                onChange={(event) =>
                  setFixed(
                    name,
                    parseValue({ type: prop.type, raw: event.target.value }),
                  )
                }
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function ConnectionSelect({
  pieceName,
  value,
  onChange,
}: {
  pieceName: string;
  value: string | undefined;
  onChange: (externalId: string) => void;
}) {
  const projectId = authenticationSession.getProjectId() ?? '';
  const { data } = appConnectionsQueries.useAppConnections({
    request: { projectId, pieceName: [pieceName], limit: CONNECTIONS_LIMIT },
    extraKeys: ['vb-agent-tool', pieceName, projectId],
  });
  const isPrivate = data?.data.some(
    (connection) =>
      connection.externalId === value &&
      typeof connection.privateToUserId === 'string',
  );
  return (
    <div className="grid grid-cols-[160px_1fr] items-center gap-3">
      <span className="text-sm">{t('Connection')}</span>
      <Select value={value ?? ''} onValueChange={onChange}>
        <SelectTrigger>
          <SelectValue placeholder={t('Pick a connection (required)')} />
        </SelectTrigger>
        <SelectContent>
          {(data?.data ?? []).map((connection) => (
            <SelectItem key={connection.id} value={connection.externalId}>
              {typeof connection.privateToUserId === 'string'
                ? t('{name} (only me)', { name: connection.displayName })
                : connection.displayName}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {isPrivate && (
        <p className="col-start-2 text-xs text-gray-11">
          {t(
            'Only you can run the agent with this connection. It does not work in flows.',
          )}
        </p>
      )}
    </div>
  );
}

function isReadAction(classification: string | undefined): boolean {
  return classification === 'READ' || classification === 'SEARCH';
}

function connectionIdOf(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const start = value.indexOf(CONNECTION_OPEN);
  const end = value.lastIndexOf(CONNECTION_CLOSE);
  return start < 0 || end <= start
    ? undefined
    : value.slice(start + CONNECTION_OPEN.length, end);
}

function parseValue({
  type,
  raw,
}: {
  type: PropertyType;
  raw: string;
}): unknown {
  if (
    type === PropertyType.NUMBER &&
    raw.trim().length > 0 &&
    !Number.isNaN(Number(raw))
  ) {
    return Number(raw);
  }
  if (type === PropertyType.CHECKBOX) {
    return raw.trim().toLowerCase() === 'true';
  }
  return raw;
}

const CONNECTIONS_LIMIT = 100;
const CONNECTION_OPEN = "{{connections['";
const CONNECTION_CLOSE = "']}}";
const HIDDEN_PROPS = new Set<PropertyType>([PropertyType.MARKDOWN]);
