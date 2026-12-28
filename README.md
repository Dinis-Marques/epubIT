# epubIT!

Aplicação desktop (Windows, macOS e Linux) que transforma PDF, DOCX, Markdown, HTML e TXT em EPUB. Gratuita e de uso livre.

## Instalar

Descarrega o instalador do teu sistema na página de [releases](https://github.com/Dinis-Marques/epubIT/releases).

## Usar

1. Arrasta um documento para a janela, ou clica para o escolher.
2. Revê os capítulos na pré-visualização e corrige o título e o autor.
3. Clica em **Guardar EPUB** e escolhe a pasta.

### Três formas de formatar

| Modo | Custo | O que precisas | Para onde vai o texto |
|---|---|---|---|
| **Regras simples** | Grátis | Nada | Fica no teu computador |
| **IA local** | Grátis | [Ollama](https://ollama.com/download) e um modelo (3 a 8 GB), que se instala nas definições | Fica no teu computador |
| **IA com chave** | Pagas o que usas | Uma [chave da API da Anthropic](https://platform.claude.com/settings/keys) | Excertos são enviados à Anthropic |

## Como funciona

1. **Ler** (`src/main/extract`): o documento é dividido em blocos numerados, cada um com o texto, a página e uma assinatura visual (tamanho, peso, alinhamento). Regras simples dão a cada bloco um papel provisório.
2. **Analisar** (`src/main/ai`): a IA vê uma amostra do livro e define o género, o estilo e as convenções.
3. **Rever**: a IA percorre o livro por excertos e corrige os papéis: capítulo, citação, verso, nota, texto a retirar…
4. **Montar** (`src/main/epub`): o código gera o EPUB 3, com índice compatível com leitores antigos.

A IA só classifica blocos e nunca devolve texto do livro, por isso não o pode alterar. O que for retirado aparece em **Texto retirado**.

## Quando algo corre mal

Em **Resolver um problema**, descreve o que está errado:

- **Corrigir com IA** volta a formatar o livro com a tua indicação. As últimas 10 correções orientam a IA nas conversões seguintes; isto pode desligar-se nas definições.
- **Reportar no GitHub** existe só para as regras simples, e só para o que elas têm obrigação de acertar. Abre um issue já preenchido, que revês antes de enviar. Leva os tamanhos de letra e os papéis detetados, mas nenhum texto do livro, a não ser que juntes um excerto.

## Privacidade

No modo **IA com chave**, excertos dos blocos do livro são enviados à API da Anthropic. As imagens nunca são enviadas. A chave é cifrada com o sistema de cada plataforma (DPAPI, Keychain ou libsecret). No Linux sem porta-chaves, dura só até fechar a aplicação.

## Limites conhecidos

- PDF digitalizados (só imagens) não são suportados: é preciso passar OCR primeiro.
- Os modelos locais enganam-se mais do que o modo com chave. Por segurança, não podem apagar parágrafos longos.
- Tabelas e fórmulas em PDF saem como texto corrido.
- O formato `.doc` antigo tem de ser convertido para `.docx`.

## Desenvolver

```bash
npm install
npm run dev     # aplicação com recarregamento
npm test        # testes
npm run dist    # instalador para o sistema atual, em dist/
```

Os três instaladores saem do GitHub Actions (`.github/workflows/build.yml`) ao publicar uma etiqueta `v*`, e ficam na página de *releases*. O botão **Reportar no GitHub** aponta sozinho para o repositório onde a versão foi criada; em versões criadas à mão, vale o campo `repository` do `package.json`. Não estão assinados: o Windows e o macOS mostram um aviso na primeira abertura.

## Licença

Copyright (C) 2026 Dinis Marques

Software livre, sob a [GNU General Public License](LICENSE), versão 3 ou posterior. Podes usar, estudar, alterar e partilhar. Se distribuíres uma versão alterada, tens de a manter livre e com o código disponível. Vem sem qualquer garantia.
