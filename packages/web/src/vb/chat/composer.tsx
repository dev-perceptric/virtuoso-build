import { t } from 'i18next';
import { FileText, Paperclip, Send, Square, X } from 'lucide-react';
import {
  ChangeEvent,
  DragEvent,
  KeyboardEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';

import { ChatConversation, ChatStatus } from './chat-api';
import { CHAT_FILES, chatUtils, MentionQuery } from './chat-utils';
import { MentionList, Mentionable, useMentionables } from './mention-list';
import { Question } from './use-ask';

export function Composer({
  conversation,
  status,
  myId,
  isBusy,
  myAnswerId,
  problem,
  onAsk,
  onStop,
}: ComposerProps) {
  const box = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const nextCaret = useRef<number | null>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [fileProblem, setFileProblem] = useState<string | null>(null);
  const [mentions, setMentions] = useState<Mentionable[]>([]);
  const [query, setQuery] = useState<MentionQuery | null>(null);
  const [highlighted, setHighlighted] = useState(0);
  const [switchedTo, setSwitchedTo] = useState<boolean | null>(null);
  const [inviting, setInviting] = useState<Mentionable[]>([]);

  useLayoutEffect(() => {
    if (nextCaret.current !== null) {
      box.current?.focus();
      box.current?.setSelectionRange(nextCaret.current, nextCaret.current);
      nextCaret.current = null;
    }
  }, [text]);

  const everyone = useMentionables({ conversation, status, myId });
  const options =
    query === null
      ? []
      : everyone
          .filter(({ name }) =>
            name.toLowerCase().includes(query.query.toLowerCase()),
          )
          .slice(0, MAX_OPTIONS);
  const named = mentions.filter(({ name }) => text.includes(`@${name}`));
  const agent = named.find(({ kind }) => kind === 'agent');
  const newPeople = named.filter(({ kind }) => kind === 'outsider');
  const namesPerson = named.some(({ kind }) => kind !== 'agent');
  const canTalk =
    status.isOn && (chatUtils.isShared(conversation) || namesPerson);
  const wantsAnswer =
    !canTalk || agent !== undefined || (switchedTo ?? !namesPerson);
  const mustWait = isBusy || (wantsAnswer && myAnswerId !== null);

  const readMention = ({ value, caret }: { value: string; caret: number }) => {
    setQuery(
      everyone.length === 0
        ? null
        : chatUtils.mentionAt({ text: value, caret }),
    );
    setHighlighted(0);
  };

  const pick = (option: Mentionable) => {
    if (query === null) {
      return;
    }
    const before = text.slice(0, query.start);
    const after = text.slice(query.start + query.query.length + 1);
    const caret = before.length + option.name.length + 2;
    setText(`${before}@${option.name} ${after.trimStart()}`);
    setMentions((current) => [
      ...current.filter(({ id }) => id !== option.id),
      option,
    ]);
    setQuery(null);
    nextCaret.current = caret;
  };

  const addFiles = (added: File[]) => {
    const refused = added
      .map((file) => chatUtils.fileProblem(file))
      .find((reason) => reason !== null);
    const good = added.filter((file) => chatUtils.fileProblem(file) === null);
    const isTooMany = files.length + good.length > CHAT_FILES.maxPerMessage;
    setFiles([...files, ...good].slice(0, CHAT_FILES.maxPerMessage));
    setFileProblem(
      refused ??
        (isTooMany
          ? t('You can add {count} files at a time.', {
              count: CHAT_FILES.maxPerMessage,
            })
          : null),
    );
  };

  const ask = async () => {
    setInviting([]);
    const kept = { text, files };
    setText('');
    setFiles([]);
    setFileProblem(null);
    const isSent = await onAsk({
      text: kept.text.trim(),
      files: kept.files,
      newPeople: newPeople.map(({ id }) => id),
      agentId: agent?.id,
      wantsAnswer,
    });
    if (isSent) {
      setMentions([]);
      return;
    }
    setText(kept.text);
    setFiles(kept.files);
  };

  const submit = () => {
    if (text.trim().length === 0 || mustWait) {
      return;
    }
    setQuery(null);
    if (newPeople.length > 0) {
      setInviting(newPeople);
      return;
    }
    ask().catch(() => undefined);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (options.length > 0) {
      const step = ARROWS[event.key];
      if (step !== undefined) {
        event.preventDefault();
        setHighlighted((highlighted + step + options.length) % options.length);
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        pick(options[highlighted]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setQuery(null);
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  };

  const onPickFiles = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles([...(event.target.files ?? [])]);
    event.target.value = '';
  };

  const onDrop = (event: DragEvent) => {
    if (status.isOn && event.dataTransfer.files.length > 0) {
      event.preventDefault();
      addFiles([...event.dataTransfer.files]);
    }
  };

  const shownProblem = fileProblem ?? problem;

  return (
    <div
      className="relative mx-auto flex w-full max-w-3xl flex-col gap-2 px-4 py-4 md:px-6"
      onDrop={onDrop}
      onDragOver={(event) => status.isOn && event.preventDefault()}
    >
      {options.length > 0 && (
        <MentionList
          options={options}
          highlighted={highlighted}
          onPick={pick}
        />
      )}
      {files.length > 0 && (
        <ul aria-label={t('Files')} className="flex flex-wrap gap-1.5">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex h-7 max-w-64 items-center gap-1.5 rounded-md border pl-2 text-sm"
            >
              <FileText className="size-3.5 shrink-0" />
              <span className="truncate">{file.name}</span>
              <Button
                variant="ghost"
                size="icon"
                className="size-6 shrink-0"
                aria-label={t('Remove {name}', { name: file.name })}
                onClick={() => setFiles(files.filter((one) => one !== file))}
              >
                <X className="size-3" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {shownProblem !== null && (
        <p role="alert" className="text-sm text-danger-11">
          {shownProblem}
        </p>
      )}
      <div className="flex items-end gap-2">
        {status.isOn && (
          <>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              accept={CHAT_FILES.accept}
              onChange={onPickFiles}
              data-testid="chat-file-input"
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('Attach a file to this chat')}
              onClick={() => picker.current?.click()}
              disabled={isBusy}
            >
              <Paperclip className="size-4" />
            </Button>
          </>
        )}
        <Textarea
          ref={box}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            readMention({
              value: event.target.value,
              caret: event.target.selectionStart,
            });
          }}
          onBlur={() => setQuery(null)}
          onKeyDown={onKeyDown}
          placeholder={
            everyone.length > 0
              ? t('Ask anything, or type @ for a person or agent')
              : t('Ask anything, or give a task')
          }
          aria-label={t('Message')}
          className="min-h-12 resize-none"
          rows={2}
        />
        {myAnswerId !== null && wantsAnswer ? (
          <Button
            onClick={() => onStop(myAnswerId)}
            aria-label={t('Stop')}
            size="icon"
          >
            <Square className="size-3.5 fill-current" />
          </Button>
        ) : (
          <Button
            onClick={submit}
            disabled={mustWait || text.trim().length === 0}
            aria-label={t('Send')}
            size="icon"
          >
            <Send className="size-4" />
          </Button>
        )}
      </div>
      {canTalk && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-gray-11">
          <label className="flex items-center gap-2">
            <Switch
              checked={wantsAnswer}
              disabled={agent !== undefined}
              onCheckedChange={setSwitchedTo}
              aria-label={t('The assistant answers')}
            />
            {wantsAnswer
              ? t('The assistant answers')
              : t('Only the people here see this, no answer')}
          </label>
          <span>{t('Everyone here sees your questions and the answers.')}</span>
        </div>
      )}
      <Dialog
        open={inviting.length > 0}
        onOpenChange={(open) => !open && setInviting([])}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {t('Add {names} to this chat?', {
                names: inviting.map(({ name }) => name).join(', '),
              })}
            </DialogTitle>
            <DialogDescription>
              {t(
                'They can read everything written here, from the first message on. Each person’s questions use only their own logins.',
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviting([])}>
              {t('Cancel')}
            </Button>
            <Button
              onClick={() => {
                ask().catch(() => undefined);
              }}
            >
              {t('Add and send')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const MAX_OPTIONS = 8;
const ARROWS: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

type ComposerProps = {
  conversation: ChatConversation | undefined;
  status: ChatStatus;
  myId: string | null;
  isBusy: boolean;
  myAnswerId: string | null;
  problem: string | null;
  onAsk: (question: Question) => Promise<boolean>;
  onStop: (messageId: string) => void;
};
