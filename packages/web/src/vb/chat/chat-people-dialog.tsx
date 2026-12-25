import { t } from 'i18next';
import { Check, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { UserAvatar } from '@/components/custom/user-avatar';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

import { ChatCandidate, ChatConversation, vbChatHooks } from './chat-api';
import { chatProblemOf } from './chat-problem';
import { chatUtils } from './chat-utils';

export function ChatPeopleDialog({
  conversation,
  myId,
}: {
  conversation: ChatConversation;
  myId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const { canInvite, needsTeam } = vbChatHooks.useStatus();
  const people = chatUtils.present(conversation.people);
  const isMine = conversation.userId === myId;
  const isShared = people.length > 1;
  if (!isShared && !(isMine && (canInvite || needsTeam))) {
    return null;
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {isShared ? (
          <Button
            variant="ghost"
            className="h-9 gap-2 px-2"
            aria-label={t('{count} people in this chat', {
              count: people.length,
            })}
          >
            <span className="flex -space-x-1.5">
              {people.slice(0, SHOWN_FACES).map((person) => (
                <UserAvatar
                  key={person.userId}
                  name={person.name}
                  email={person.email}
                  imageUrl={person.imageUrl}
                  size={24}
                  disableTooltip
                  className="ring-2 ring-gray-1"
                />
              ))}
            </span>
            <span className="text-sm text-gray-11">{people.length}</span>
          </Button>
        ) : (
          <Button variant="outline" size="sm" className="gap-2">
            <UserPlus className="size-4" />
            {t('Add people')}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('People in this chat')}</DialogTitle>
          <DialogDescription>
            {needsTeam
              ? t(
                  'This project is only yours. Start the chat in a team project to write with others.',
                )
              : t(
                  'They can read everything written here, from the first message on. Each person’s questions use only their own logins.',
                )}
          </DialogDescription>
        </DialogHeader>
        {!needsTeam && <PeopleList conversation={conversation} myId={myId} />}
        {isMine && canInvite && <AddPeople conversation={conversation} />}
      </DialogContent>
    </Dialog>
  );
}

function PeopleList({
  conversation,
  myId,
}: {
  conversation: ChatConversation;
  myId: string | null;
}) {
  const navigate = useNavigate();
  const remove = vbChatHooks.useRemovePerson();
  const isMine = conversation.userId === myId;

  const removePerson = async (userId: string) => {
    await remove.mutateAsync({ id: conversation.id, userId });
    if (userId === myId) {
      navigate('/chat');
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <ul className="flex max-h-60 flex-col gap-1 overflow-y-auto">
        {chatUtils.present(conversation.people).map((person) => (
          <li key={person.userId} className="flex items-center gap-3 py-1.5">
            <Face person={person} />
            {person.kind === 'owner' ? (
              <span className="text-xs text-gray-11">
                {t('Started this chat')}
              </span>
            ) : (
              (isMine || person.userId === myId) && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={remove.isPending}
                  aria-label={
                    person.userId === myId
                      ? t('Leave chat')
                      : t('Remove {name}', { name: person.name })
                  }
                  onClick={() => {
                    removePerson(person.userId).catch(() => undefined);
                  }}
                >
                  {person.userId === myId ? t('Leave') : t('Remove')}
                </Button>
              )
            )}
          </li>
        ))}
      </ul>
      {remove.isError && <Problem error={remove.error} />}
    </div>
  );
}

function AddPeople({ conversation }: { conversation: ChatConversation }) {
  const { data } = vbChatHooks.useCandidates();
  const add = vbChatHooks.useAddPeople();
  const [picked, setPicked] = useState<string[]>([]);
  const present = new Set(
    chatUtils.present(conversation.people).map((person) => person.userId),
  );
  const candidates = (data ?? []).filter(
    (candidate) => !present.has(candidate.userId),
  );

  if (data !== undefined && candidates.length === 0) {
    return (
      <p className="border-t pt-4 text-sm text-gray-11">
        {t(
          'Everyone who can use Chat in this project is here. To add someone else, add them to the project first.',
        )}
      </p>
    );
  }

  const toggle = (userId: string) =>
    setPicked((current) =>
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId],
    );

  return (
    <div className="flex flex-col gap-3 border-t pt-4">
      <Command className="h-auto rounded-md border">
        <CommandInput placeholder={t('Find a teammate')} />
        <CommandList className="max-h-48">
          <CommandEmpty>{t('Nobody with this name.')}</CommandEmpty>
          {candidates.map((candidate) => (
            <CommandItem
              key={candidate.userId}
              value={`${candidate.name} ${candidate.email}`}
              onSelect={() => toggle(candidate.userId)}
              className="gap-3"
            >
              <Face person={candidate} />
              <Check
                className={cn(
                  'size-4',
                  !picked.includes(candidate.userId) && 'invisible',
                )}
              />
            </CommandItem>
          ))}
        </CommandList>
      </Command>
      {add.isError && <Problem error={add.error} />}
      <Button
        disabled={picked.length === 0 || add.isPending}
        onClick={() =>
          add.mutate(
            { id: conversation.id, userIds: picked },
            { onSuccess: () => setPicked([]) },
          )
        }
      >
        {picked.length > 1
          ? t('Add {count} people', { count: picked.length })
          : t('Add to chat')}
      </Button>
    </div>
  );
}

function Face({ person }: { person: ChatCandidate }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <UserAvatar
        name={person.name}
        email={person.email}
        imageUrl={person.imageUrl}
        size={28}
        className="size-7"
        disableTooltip
      />
      <div className="flex min-w-0 flex-col">
        <span className="truncate text-sm">{person.name}</span>
        <span className="truncate text-xs text-gray-11">{person.email}</span>
      </div>
    </div>
  );
}

function Problem({ error }: { error: Error }) {
  return (
    <p role="alert" className="text-sm text-danger-11">
      {chatProblemOf(error)}
    </p>
  );
}

const SHOWN_FACES = 4;
