import { formErrors } from '@activepieces/core-utils';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { Plug, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';

import { vbChatHooks } from './chat-api';

export function ChatMcpDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Outside tools (MCP)')}</DialogTitle>
          <DialogDescription>
            {t(
              'Add MCP servers so Chat can use their tools. Everyone in this project shares this list.',
            )}
          </DialogDescription>
        </DialogHeader>
        <McpServerList />
        <McpServerForm key={open ? 'open' : 'closed'} />
      </DialogContent>
    </Dialog>
  );
}

function McpServerList() {
  const {
    data: servers,
    isLoadingError,
    refetch,
  } = vbChatHooks.useMcpServers();
  const remove = vbChatHooks.useRemoveMcpServer();
  if (isLoadingError) {
    return (
      <Button variant="outline" size="sm" onClick={() => refetch()}>
        {t('Try again')}
      </Button>
    );
  }
  if (servers === undefined || servers.length === 0) {
    return <p className="text-sm text-gray-11">{t('No MCP servers yet.')}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {servers.map((server) => (
        <li
          key={server.id}
          className="flex items-center gap-3 rounded-md border px-3 py-2"
        >
          <Plug className="size-4 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{server.name}</p>
            <p className="truncate text-xs text-gray-11">{server.url}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label={t('Remove')}
            onClick={() => remove.mutate(server.id)}
          >
            <Trash2 className="size-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function McpServerForm() {
  const add = vbChatHooks.useAddMcpServer();
  const form = useForm<McpServerFormValues>({
    resolver: zodResolver(McpServerFormSchema),
    defaultValues: emptyValues(),
    mode: 'onChange',
  });

  const handleSubmit = async (values: McpServerFormValues) => {
    form.clearErrors('root.serverError');
    try {
      await add.mutateAsync({
        name: values.name,
        url: values.url,
        token: values.token.length > 0 ? values.token : undefined,
      });
      form.reset(emptyValues());
    } catch {
      form.setError('root.serverError', {
        type: 'manual',
        message: t('Could not add this server.'),
      });
    }
  };

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(handleSubmit)}
        className="flex flex-col gap-3 border-t pt-4"
      >
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Name')}</FormLabel>
              <FormControl>
                <Input {...field} placeholder={t('Company wiki')} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="url"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Server address')}</FormLabel>
              <FormControl>
                <Input {...field} placeholder="https://example.com/mcp" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="token"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Access token (optional)')}</FormLabel>
              <FormControl>
                <Input {...field} type="password" autoComplete="off" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {form.formState.errors.root?.serverError && (
          <p className="text-sm text-destructive">
            {form.formState.errors.root.serverError.message}
          </p>
        )}
        <Button type="submit" loading={add.isPending} className="self-start">
          {t('Add server')}
        </Button>
      </form>
    </Form>
  );
}

function emptyValues(): McpServerFormValues {
  return { name: '', url: '', token: '' };
}

const McpServerFormSchema = z.object({
  name: z.string().trim().min(1, formErrors.required),
  url: z
    .string()
    .trim()
    .regex(/^https:\/\/\S+$/, 'mcpUrlMustBeHttps'),
  token: z.string(),
});

type McpServerFormValues = z.infer<typeof McpServerFormSchema>;
