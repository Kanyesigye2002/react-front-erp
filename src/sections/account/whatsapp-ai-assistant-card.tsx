import type {
  WhatsappAiTone,
  WhatsappAiEmojiUsage,
  WhatsappAiOrderAction,
  WhatsappAiHumanHandoff,
  WhatsappAutoReplyConfig,
  WhatsappAiResponseStyle,
  WhatsappAiAssistantConfig,
  WhatsappAiCatalogLinkMode,
  WhatsappSimulationMessage,
} from 'src/api/firestore/whatsapp';

import { useState } from 'react';

import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Switch from '@mui/material/Switch';
import Divider from '@mui/material/Divider';
import Collapse from '@mui/material/Collapse';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import CardHeader from '@mui/material/CardHeader';
import IconButton from '@mui/material/IconButton';
import Typography from '@mui/material/Typography';
import LoadingButton from '@mui/lab/LoadingButton';
import FormControlLabel from '@mui/material/FormControlLabel';

import { useBoolean } from 'src/hooks/use-boolean';

import { getFirebaseErrorMessage } from 'src/utils/firebase-error';

import { useTranslate } from 'src/locales';
import { simulateWhatsappAssistantCf } from 'src/api/firestore/whatsapp';

import { toast } from 'src/components/snackbar';
import { Iconify } from 'src/components/iconify';

// ----------------------------------------------------------------------

const QUICK_PROMPTS = [
  'O que vocês recomendam?',
  'Quero pedir pra entrega',
  'Vocês estão abertos agora?',
];

type Props = {
  enterpriseId?: string;
  storeName?: string;
  aiProviderConfigured?: boolean;
  value: WhatsappAiAssistantConfig;
  autoReplyDraft: WhatsappAutoReplyConfig;
  onChange: (next: WhatsappAiAssistantConfig) => void;
  onSave: () => Promise<void>;
  saving: boolean;
  canEdit: boolean;
};

export function WhatsappAiAssistantCard({
  enterpriseId,
  storeName,
  aiProviderConfigured,
  value,
  autoReplyDraft,
  onChange,
  onSave,
  saving,
  canEdit,
}: Props) {
  const { t } = useTranslate('common');
  const open = useBoolean(true);

  const [messages, setMessages] = useState<WhatsappSimulationMessage[]>([]);
  const [draftInput, setDraftInput] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const handleSendSimulation = async (customText?: string) => {
    const text = (customText ?? draftInput).trim();
    if (!text || !enterpriseId || simulating) return;

    const nowTime = new Date().toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const nextHistory: WhatsappSimulationMessage[] = [
      ...messages,
      { role: 'user', content: text, at: nowTime },
    ];
    setMessages(nextHistory);
    setDraftInput('');
    setSimulating(true);
    setFallbackNotice(null);

    try {
      const res = await simulateWhatsappAssistantCf({
        enterpriseId,
        message: text,
        history: messages,
        draftAiAssistant: value,
        draftAutoReply: autoReplyDraft,
      });

      const replyTime = new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.reply, at: replyTime },
      ]);

      if (res.usedFallback && res.fallbackReason) {
        setFallbackNotice(res.fallbackReason);
      }
    } catch (error) {
      toast.error(
        getFirebaseErrorMessage(error, 'Não foi possível simular a resposta do Atendente IA')
      );
    } finally {
      setSimulating(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title={t('whatsappAttendance.ai.title', {
          defaultValue: 'Atendente IA da Loja (WhatsApp)',
        })}
        subheader={t('whatsappAttendance.ai.subheader', {
          defaultValue:
            'Configure a personalidade e as regras da IA padrão do sistema para recomendar itens do seu cardápio real, tirar dúvidas e direcionar clientes para o pedido online.',
        })}
        action={
          <IconButton onClick={open.onToggle}>
            <Iconify
              icon={open.value ? 'eva:arrow-ios-upward-fill' : 'eva:arrow-ios-downward-fill'}
            />
          </IconButton>
        }
        sx={{ mb: 2 }}
      />

      <Collapse in={open.value}>
        <Divider />

        <Box
          sx={{
            p: 3,
            display: 'grid',
            gap: 3,
            gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1fr) 360px' },
            alignItems: 'start',
          }}
        >
          {/* Left Column: Personality + Orders Settings */}
          <Stack spacing={2.5}>
            {aiProviderConfigured === false && (
              <Alert severity="warning">
                Chave <code>AI_API_KEY</code> ainda não configurada em <code>functions/.env</code>.
                Você já pode configurar a personalidade e testar o simulador (em modo prévia
                determinística do catálogo).
              </Alert>
            )}

            <Stack
              direction={{ xs: 'column', sm: 'row' }}
              spacing={2}
              alignItems={{ xs: 'stretch', sm: 'center' }}
              justifyContent="space-between"
            >
              <FormControlLabel
                control={
                  <Switch
                    checked={value.enabled}
                    disabled={!canEdit}
                    onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
                  />
                }
                label={
                  <Box>
                    <Typography variant="subtitle2">
                      {t('whatsappAttendance.ai.enableLabel', {
                        defaultValue: 'Ativar Atendente IA no WhatsApp',
                      })}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Lê automaticamente seu cardápio ativo, horários de funcionamento e taxas.
                    </Typography>
                  </Box>
                }
              />

              <TextField
                size="small"
                label="Nome do atendente"
                value={value.assistantName}
                disabled={!canEdit}
                onChange={(e) => onChange({ ...value, assistantName: e.target.value })}
                sx={{ minWidth: { sm: 220 } }}
              />
            </Stack>

            <Divider />

            <Typography variant="subtitle1">
              {t('whatsappAttendance.ai.personalitySection', { defaultValue: 'Personalidade' })}
            </Typography>

            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' },
              }}
            >
              <TextField
                select
                size="small"
                label="Estilo de resposta"
                value={value.responseStyle}
                disabled={!canEdit}
                onChange={(e) =>
                  onChange({ ...value, responseStyle: e.target.value as WhatsappAiResponseStyle })
                }
              >
                <MenuItem value="direct">Objetivo e direto</MenuItem>
                <MenuItem value="detailed">Detalhado e consultivo</MenuItem>
              </TextField>

              <TextField
                select
                size="small"
                label="Tom"
                value={value.tone}
                disabled={!canEdit}
                onChange={(e) => onChange({ ...value, tone: e.target.value as WhatsappAiTone })}
              >
                <MenuItem value="friendly">Feliz e educada</MenuItem>
                <MenuItem value="professional">Profissional e formal</MenuItem>
                <MenuItem value="casual">Descontraído</MenuItem>
              </TextField>

              <TextField
                select
                size="small"
                label="Emojis nas mensagens"
                value={value.emojiUsage}
                disabled={!canEdit}
                onChange={(e) =>
                  onChange({ ...value, emojiUsage: e.target.value as WhatsappAiEmojiUsage })
                }
              >
                <MenuItem value="none">Sem emojis</MenuItem>
                <MenuItem value="moderate">Uso moderado</MenuItem>
                <MenuItem value="high">Bastante</MenuItem>
              </TextField>
            </Box>

            <Box>
              <FormControlLabel
                control={
                  <Switch
                    checked={value.useAdvancedPrompt}
                    disabled={!canEdit}
                    onChange={(e) => onChange({ ...value, useAdvancedPrompt: e.target.checked })}
                  />
                }
                label="Usar personalidade avançada (instruções extras com suas palavras)"
              />

              <Collapse in={value.useAdvancedPrompt}>
                <TextField
                  fullWidth
                  multiline
                  rows={3}
                  sx={{ mt: 1 }}
                  label="Instruções adicionais para a IA"
                  placeholder="Ex.: Sempre destaque nossos combos promocionais da semana e avise que entregamos em até 40 minutos."
                  value={value.customInstructions}
                  disabled={!canEdit}
                  onChange={(e) => onChange({ ...value, customInstructions: e.target.value })}
                />
              </Collapse>
            </Box>

            <Divider />

            <Typography variant="subtitle1">
              {t('whatsappAttendance.ai.ordersSection', { defaultValue: 'Pedidos e atendimento' })}
            </Typography>

            <Box
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' },
              }}
            >
              <TextField
                select
                size="small"
                label="Quando o cliente quer pedir"
                value={value.orderAction}
                disabled={!canEdit}
                onChange={(e) =>
                  onChange({ ...value, orderAction: e.target.value as WhatsappAiOrderAction })
                }
              >
                <MenuItem value="send_catalog_link">Mandar link do cardápio</MenuItem>
                <MenuItem value="guide_then_link">Recomendar itens e mandar link</MenuItem>
              </TextField>

              <TextField
                select
                size="small"
                label="Quando o link do cardápio vai"
                value={value.catalogLinkMode}
                disabled={!canEdit}
                onChange={(e) =>
                  onChange({
                    ...value,
                    catalogLinkMode: e.target.value as WhatsappAiCatalogLinkMode,
                  })
                }
              >
                <MenuItem value="first_and_on_request">
                  Na primeira resposta e quando pedir
                </MenuItem>
                <MenuItem value="on_request_only">Somente quando o cliente pedir</MenuItem>
              </TextField>

              <TextField
                select
                size="small"
                label="Chamar alguém se o cliente insistir"
                value={value.humanHandoffMode}
                disabled={!canEdit}
                onChange={(e) =>
                  onChange({
                    ...value,
                    humanHandoffMode: e.target.value as WhatsappAiHumanHandoff,
                  })
                }
              >
                <MenuItem value="never">Nunca</MenuItem>
                <MenuItem value="on_request">Se o cliente pedir atendente</MenuItem>
                <MenuItem value="on_insistence">Se o cliente insistir (2x)</MenuItem>
              </TextField>

              <TextField
                select
                size="small"
                label="Pausa da IA após transferir p/ humano"
                value={value.handoffPauseMinutes}
                disabled={!canEdit || value.humanHandoffMode === 'never'}
                onChange={(e) =>
                  onChange({ ...value, handoffPauseMinutes: Number(e.target.value) })
                }
              >
                <MenuItem value={15}>15 minutos</MenuItem>
                <MenuItem value={30}>30 minutos (Recomendado)</MenuItem>
                <MenuItem value={60}>60 minutos</MenuItem>
              </TextField>
            </Box>

            <TextField
              fullWidth
              size="small"
              label="Mensagem fixa de abertura (opcional)"
              placeholder="Ex.: Olá! Sou a assistente virtual da loja, como posso ajudar hoje?"
              value={value.fixedOpeningMessage}
              disabled={!canEdit}
              onChange={(e) => onChange({ ...value, fixedOpeningMessage: e.target.value })}
            />

            {canEdit && (
              <Stack direction="row" justifyContent="flex-end">
                <LoadingButton
                  variant="contained"
                  loading={saving}
                  startIcon={<Iconify icon="solar:diskette-bold" />}
                  onClick={onSave}
                >
                  {t('whatsappAttendance.ai.save', { defaultValue: 'Salvar Atendente IA' })}
                </LoadingButton>
              </Stack>
            )}
          </Stack>

          {/* Right Column: Live Chat Simulator */}
          <Card
            variant="outlined"
            sx={{
              display: 'flex',
              flexDirection: 'column',
              height: 560,
              overflow: 'hidden',
              bgcolor: 'background.neutral',
            }}
          >
            <Stack
              direction="row"
              alignItems="center"
              justifyContent="space-between"
              sx={{
                px: 2,
                py: 1.5,
                bgcolor: 'background.paper',
                borderBottom: (theme) => `1px solid ${theme.vars.palette.divider}`,
              }}
            >
              <Stack direction="row" alignItems="center" spacing={1.25} sx={{ minWidth: 0 }}>
                <Avatar sx={{ width: 32, height: 32, bgcolor: 'primary.main', fontSize: 14 }}>
                  {(storeName || 'L').slice(0, 1).toUpperCase()}
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>
                    {storeName || 'Sua Loja'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" noWrap>
                    Simulação de conversa
                  </Typography>
                </Box>
              </Stack>

              <Button
                size="small"
                color="inherit"
                startIcon={<Iconify icon="solar:refresh-bold" width={15} />}
                onClick={() => {
                  setMessages([]);
                  setFallbackNotice(null);
                }}
              >
                Nova conversa
              </Button>
            </Stack>

            <Stack
              spacing={1.5}
              sx={{
                flex: 1,
                overflowY: 'auto',
                p: 2,
              }}
            >
              {messages.length === 0 && (
                <Box sx={{ textAlign: 'center', my: 'auto', px: 1 }}>
                  <Typography variant="body2" color="text.secondary">
                    Teste aqui como a IA da sua loja responde usando o catálogo e as regras atuais
                    (mesmo antes de salvar).
                  </Typography>
                </Box>
              )}

              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                return (
                  <Box
                    key={`${msg.role}-${idx}`}
                    sx={{
                      alignSelf: isUser ? 'flex-end' : 'flex-start',
                      maxWidth: '88%',
                    }}
                  >
                    <Box
                      sx={{
                        px: 1.5,
                        py: 1,
                        borderRadius: 1.5,
                        bgcolor: isUser ? 'primary.lighter' : 'background.paper',
                        color: 'text.primary',
                        boxShadow: (theme) => theme.customShadows.z1,
                        whiteSpace: 'pre-line',
                        wordBreak: 'break-word',
                      }}
                    >
                      <Typography variant="body2">{msg.content}</Typography>
                      {msg.at && (
                        <Typography
                          variant="caption"
                          color="text.disabled"
                          sx={{ display: 'block', textAlign: 'right', mt: 0.5, fontSize: 10 }}
                        >
                          {msg.at}
                        </Typography>
                      )}
                    </Box>
                  </Box>
                );
              })}

              {simulating && (
                <Typography variant="caption" color="text.secondary">
                  {value.assistantName || 'Atendente'} está digitando...
                </Typography>
              )}

              {fallbackNotice && (
                <Alert severity="info" sx={{ py: 0.5, fontSize: 12 }}>
                  {fallbackNotice}
                </Alert>
              )}
            </Stack>

            <Box
              sx={{
                p: 1.5,
                bgcolor: 'background.paper',
                borderTop: (theme) => `1px solid ${theme.vars.palette.divider}`,
              }}
            >
              <Stack
                direction="row"
                spacing={0.75}
                sx={{ mb: 1, overflowX: 'auto', pb: 0.25 }}
              >
                {QUICK_PROMPTS.map((promptText) => (
                  <Chip
                    key={promptText}
                    size="small"
                    variant="outlined"
                    label={promptText}
                    disabled={simulating}
                    onClick={() => handleSendSimulation(promptText)}
                  />
                ))}
              </Stack>

              <Stack direction="row" spacing={1}>
                <TextField
                  fullWidth
                  size="small"
                  placeholder="Escreva como um cliente..."
                  value={draftInput}
                  disabled={simulating}
                  onChange={(e) => setDraftInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendSimulation();
                    }
                  }}
                />
                <IconButton
                  color="primary"
                  disabled={simulating || !draftInput.trim()}
                  onClick={() => handleSendSimulation()}
                >
                  <Iconify icon="solar:plain-bold" width={20} />
                </IconButton>
              </Stack>
            </Box>
          </Card>
        </Box>
      </Collapse>
    </Card>
  );
}
