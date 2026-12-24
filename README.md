# minicode

Editor de código minimalista e focado em produtividade, feito com Tauri (Rust) e React.

## O que já funciona

- **Árvore de arquivos** da pasta aberta, atualizada sozinha quando algo muda no disco (inclusive quando um agente cria ou edita arquivos).
- **Editor** com abas, realce de sintaxe e salvamento com `Cmd+S`.
- **Git** (somente leitura): status, branches, histórico e diff da worktree ou do arquivo aberto.
- **Pull requests** via GitHub CLI (`gh`), com link para abrir no navegador.
- **Claude** (API da Anthropic): envia o arquivo aberto e/ou o diff do Git e mostra a resposta. `Cmd+Enter` envia.

## Requisitos

- Node.js 20+ e npm
- Rust (via [rustup](https://rustup.rs))
- No macOS: Xcode Command Line Tools (`xcode-select --install`)
- Opcional: `gh` logado (`gh auth login`) para a aba de PRs
- Opcional: chave da API da Anthropic (veja abaixo)

## Rodar em desenvolvimento

```bash
npm install
npm run tauri dev
```

## Gerar o app

```bash
npm run tauri build
```

O instalador fica em `src-tauri/target/release/bundle/`.

## Chave da Anthropic

Você pode:

1. Colar a chave no painel **Claude** do app (ela é salva em `~/.config/minicode/anthropic_api_key`, com permissão só para o seu usuário), ou
2. Exportar a variável `ANTHROPIC_API_KEY` antes de abrir o app pelo terminal.

O modelo padrão é `claude-sonnet-5-6` e pode ser trocado no próprio painel.

## Filosofia

Cada função nova precisa responder: "isso é essencial para o fluxo de código ou é ruído?". Se for ruído, fica de fora.

## Limites da versão atual

- Só leitura no Git (sem commit, push ou merge pela interface).
- Arquivos acima de 2 MB não abrem no editor.
- Sem busca no projeto, sem terminal integrado e sem paleta de comandos ainda.

## Licença

A definir antes da publicação.
