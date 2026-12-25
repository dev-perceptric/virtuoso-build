import { t } from 'i18next';
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';

import { vbChatHooks } from './chat-api';
import { ChatMcpDialog } from './chat-mcp-dialog';
import { ConversationList } from './conversation-list';
import { ConversationView } from './conversation-view';

export function VbChatPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const { key: placeKey } = useLocation();
  const [mcpOpen, setMcpOpen] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  vbChatHooks.useLiveChanges(conversationId);

  useEffect(() => setListOpen(false), [placeKey]);

  return (
    <div className="flex h-full min-h-0 w-full">
      <aside className="hidden w-64 shrink-0 flex-col border-r md:flex">
        <ConversationList
          activeId={conversationId}
          onOpenMcp={() => setMcpOpen(true)}
        />
      </aside>
      <Sheet open={listOpen} onOpenChange={setListOpen}>
        <SheetContent side="left" className="gap-0">
          <SheetHeader>
            <SheetTitle>{t('Chats')}</SheetTitle>
            <SheetDescription className="sr-only">
              {t('Open one of your chats')}
            </SheetDescription>
          </SheetHeader>
          <ConversationList
            activeId={conversationId}
            onOpenMcp={() => {
              setListOpen(false);
              setMcpOpen(true);
            }}
          />
        </SheetContent>
      </Sheet>
      <ConversationView
        key={conversationId ?? 'new'}
        conversationId={conversationId}
        onOpenList={() => setListOpen(true)}
      />
      <ChatMcpDialog open={mcpOpen} onOpenChange={setMcpOpen} />
    </div>
  );
}
