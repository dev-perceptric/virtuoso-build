import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { vbAiUseHooks } from '../ai-use/ai-use-api';

import { vbChatApi, vbChatHooks } from './chat-api';
import { chatProblemOf } from './chat-problem';

export function useAsk({
  conversationId,
}: {
  conversationId: string | undefined;
}) {
  const navigate = useNavigate();
  const create = vbChatHooks.useCreate();
  const addPeople = vbChatHooks.useAddPeople();
  const send = vbChatHooks.useSend();
  const refreshAiStatus = vbAiUseHooks.useRefreshStatus();
  const [pending, setPending] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const startedId = useRef<string | undefined>(conversationId);
  const uploaded = useRef(new Map<File, string>());

  const deliver = async (question: Question): Promise<string> => {
    startedId.current ??= (await create.mutateAsync()).id;
    const id = startedId.current;
    if (question.newPeople.length > 0) {
      await addPeople.mutateAsync({ id, userIds: question.newPeople });
    }
    const fileIds: string[] = [];
    for (const file of question.files) {
      const fileId =
        uploaded.current.get(file) ??
        (await vbChatApi.uploadFile({ id, file })).id;
      uploaded.current.set(file, fileId);
      fileIds.push(fileId);
    }
    await send.mutateAsync({
      id,
      text: question.text,
      wantsAnswer: question.wantsAnswer,
      fileIds,
      agentId: question.agentId,
    });
    return id;
  };

  const ask = async (question: Question): Promise<boolean> => {
    setPending(question.text);
    setProblem(null);
    try {
      const id = await deliver(question);
      refreshAiStatus().catch(() => undefined);
      if (conversationId === undefined) {
        navigate(`/chat/${id}`);
      }
      return true;
    } catch (error) {
      setProblem(chatProblemOf(error));
      return false;
    } finally {
      setPending(null);
    }
  };

  return { ask, pending, problem };
}

export type Question = {
  text: string;
  files: File[];
  newPeople: string[];
  agentId: string | undefined;
  wantsAnswer: boolean;
};
