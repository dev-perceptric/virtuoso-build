import { t } from 'i18next';
import { FileText, Globe, Upload, X } from 'lucide-react';
import { ChangeEvent, DragEvent, FormEvent, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

import { ConnectForm } from './connected-places';
import { connectedServices } from './connected-services';
import {
  ConnectedKind,
  LibraryKind,
  LibraryRefresh,
  LibraryScope,
  RefusedFile,
  vbLibraryHooks,
} from './library-api';
import { libraryUtils } from './library-utils';
import { NotionForm } from './notion-pages';
import { RefreshPicker } from './refresh-picker';
import { ScopePicker } from './scope-picker';
import { SourceIcon } from './source-icon';

export function AddSourceDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        {open && <AddSource onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AddSource({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<LibraryKind | null>(null);
  const { data: status } = vbLibraryHooks.useStatus();
  const hasNotion = (status?.notion ?? null) !== null;
  const back = () => setKind(null);
  if (kind === 'website') {
    return <WebsiteForm onBack={back} onDone={onDone} />;
  }
  if (kind === 'notion') {
    return <NotionForm onBack={back} onDone={onDone} />;
  }
  if (kind === 'github' || kind === 'confluence') {
    return <ConnectForm kind={kind} onBack={back} onDone={onDone} />;
  }
  if (kind === 'files') {
    return <FilesForm onBack={back} onDone={onDone} />;
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{t('Add a source')}</DialogTitle>
        <DialogDescription>
          {t('What should Chat and agents be able to search?')}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <KindButton
          icon={<Globe className="size-5" />}
          title={t('Website')}
          text={t('Paste a link and we read its pages')}
          onClick={() => setKind('website')}
        />
        {hasNotion && (
          <KindButton
            icon={<SourceIcon kind="notion" className="size-4" />}
            title={t('Notion')}
            text={t('Pick the pages to include')}
            onClick={() => setKind('notion')}
          />
        )}
        {CONNECTED_KINDS.filter((one) => (status?.[one] ?? null) !== null).map(
          (one) => (
            <KindButton
              key={one}
              icon={<SourceIcon kind={one} className="size-4" />}
              title={connectedServices[one].name}
              text={connectedServices[one].texts().about}
              onClick={() => setKind(one)}
            />
          ),
        )}
        <KindButton
          icon={<FileText className="size-5" />}
          title={t('Files')}
          text={t('PDF, Word or text, including files from Google Drive')}
          onClick={() => setKind('files')}
        />
      </div>
    </>
  );
}

function KindButton({
  icon,
  title,
  text,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="outline"
      className="h-auto justify-start gap-3 px-4 py-3 text-left whitespace-normal"
      onClick={onClick}
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        {icon}
      </span>
      <span className="flex flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        <span className="text-xs font-normal text-gray-11">{text}</span>
      </span>
    </Button>
  );
}

function WebsiteForm({ onBack, onDone }: FormProps) {
  const add = vbLibraryHooks.useAddWebsite();
  const [url, setUrl] = useState('');
  const [scope, setScope] = useState<LibraryScope>('team');
  const [refresh, setRefresh] = useState<LibraryRefresh>('weekly');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate({ url: url.trim(), scope, refresh }, { onSuccess: onDone });
  };
  return (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{t('Add a website')}</DialogTitle>
        <DialogDescription>
          {t(
            'We read up to 200 public pages. Paste a link to one section, like example.com/help, to read only that part.',
          )}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor="library-url">{t('Link')}</Label>
        <Input
          id="library-url"
          autoFocus
          value={url}
          inputMode="url"
          placeholder="https://example.com"
          onChange={(event) => setUrl(event.target.value)}
        />
      </div>
      <ScopePicker value={scope} onChange={setScope} />
      <RefreshPicker value={refresh} onChange={setRefresh} />
      {add.isError && (
        <p role="alert" className="text-sm text-danger-11">
          {libraryUtils.problemText(libraryUtils.codeOf(add.error))}
        </p>
      )}
      <FormButtons
        onBack={onBack}
        isPending={add.isPending}
        disabled={url.trim().length === 0}
      />
    </form>
  );
}

function FilesForm({ onBack, onDone }: FormProps) {
  const add = vbLibraryHooks.useAddFiles();
  const [files, setFiles] = useState<File[]>([]);
  const [scope, setScope] = useState<LibraryScope>('team');
  const [refused, setRefused] = useState<RefusedFile[]>([]);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const problems = await add.mutateAsync({
      name: libraryUtils.fileSourceName(files),
      scope,
      files,
    });
    if (problems.length === 0) {
      onDone();
      return;
    }
    setRefused(problems);
    setFiles([]);
  };
  return (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <DialogHeader>
        <DialogTitle>{t('Add files')}</DialogTitle>
        <DialogDescription>
          {t('PDF, Word (.docx), text or Markdown, up to 20 MB each.')}
        </DialogDescription>
      </DialogHeader>
      <FilePicker files={files} onChange={setFiles} />
      <ScopePicker value={scope} onChange={setScope} />
      <RefusedFiles files={refused} />
      {add.isError && (
        <p role="alert" className="text-sm text-danger-11">
          {libraryUtils.problemText(libraryUtils.codeOf(add.error))}
        </p>
      )}
      <FormButtons
        onBack={onBack}
        isPending={add.isPending}
        disabled={files.length === 0}
      />
    </form>
  );
}

function FilePicker({
  files,
  onChange,
}: {
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [isOver, setIsOver] = useState(false);
  const add = (added: FileList | null) => {
    const names = new Set(files.map((file) => file.name));
    onChange([
      ...files,
      ...[...(added ?? [])].filter((file) => !names.has(file.name)),
    ]);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsOver(false);
    add(event.dataTransfer.files);
  };
  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    add(event.target.files);
    event.target.value = '';
  };
  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          'flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-sm text-gray-11',
          isOver && 'border-accent-9 bg-accent-3',
        )}
        onDragOver={(event) => {
          event.preventDefault();
          setIsOver(true);
        }}
        onDragLeave={() => setIsOver(false)}
        onDrop={onDrop}
      >
        <Upload className="size-5" />
        {t('Drop files here')}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => input.current?.click()}
        >
          {t('Choose files')}
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPTED}
          className="hidden"
          aria-label={t('Choose files')}
          onChange={onPick}
        />
      </div>
      {files.length > 0 && (
        <ul className="flex max-h-40 flex-col overflow-y-auto">
          {files.map((file) => (
            <li key={file.name} className="flex items-center gap-2 text-sm">
              <FileText className="size-4 shrink-0 text-gray-11" />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label={t('Leave out {name}', { name: file.name })}
                onClick={() =>
                  onChange(files.filter((other) => other !== file))
                }
              >
                <X className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FormButtons({
  onBack,
  isPending,
  disabled,
}: {
  onBack: () => void;
  isPending: boolean;
  disabled: boolean;
}) {
  return (
    <div className="flex justify-between gap-2">
      <Button type="button" variant="ghost" onClick={onBack}>
        {t('Back')}
      </Button>
      <Button type="submit" loading={isPending} disabled={disabled}>
        {t('Start reading')}
      </Button>
    </div>
  );
}

export function RefusedFiles({ files }: { files: RefusedFile[] }) {
  if (files.length === 0) {
    return null;
  }
  return (
    <ul role="alert" className="flex flex-col gap-1 text-sm text-danger-11">
      {files.map((file) => (
        <li key={file.name}>
          {file.name}: {libraryUtils.problemText(file.code)}
        </li>
      ))}
    </ul>
  );
}

const CONNECTED_KINDS: ConnectedKind[] = ['github', 'confluence'];

export const ACCEPTED = '.pdf,.docx,.txt,.md,.markdown';

type FormProps = { onBack: () => void; onDone: () => void };
