# Icarus

Editor de código minimalista para quem trabalha com Git e com o Claude Code. Feito com Tauri (Rust) e React.

![Editor do Icarus: arquivos à esquerda, código no meio e painel do Git à direita](docs/fotos/editor.png)

<sub>As fotos usam um projeto de exemplo ("loja-api") com dados fictícios.</sub>

## Como a tela é organizada

| Coluna | O que tem |
| --- | --- |
| Esquerda | Arquivos da pasta aberta |
| Meio | Editor, Terminais ou Grafo |
| Direita | Git ou Claude |

## O que já funciona

### Arquivos e editor

- Árvore de arquivos que se atualiza sozinha quando algo muda no disco (inclusive quando um agente cria ou edita arquivos), com as cores do Git.
- Abas, realce de sintaxe e salvamento com `Cmd+S`.
- Aviso antes de perder texto não salvo.

### Git (somente leitura)

- Status, branches, histórico e diff da worktree ou do arquivo aberto.
- Histórico em árvore, com uma linha para cada branch.
- Pull requests pelo GitHub CLI (`gh`), com link para abrir no navegador.

![Histórico do Git em árvore, no painel da direita](docs/fotos/historico.png)

### Worktrees

- Lista das worktrees (cópias de trabalho do mesmo repositório) e criação de uma nova pela tela.

![Lista de worktrees](docs/fotos/worktrees.png)

### Terminais com o Claude Code

- Terminais dentro do app: com o Claude Code, escolhendo o modelo ao abrir, ou um terminal simples.

![Tela de terminais](docs/fotos/terminais.png)

### Painel do Claude

- Quanto resta da sessão e da semana do plano, com gráficos de 24 horas e de 7 dias.
- Monta uma pergunta com o arquivo aberto e o diff, e copia o texto para colar no terminal.

![Painel de uso do Claude](docs/fotos/claude.png)

### Temas

- Três temas prontos: Dracula (padrão), Icarus Grafite e Nord.
- Dá para duplicar, editar as cores, importar e exportar em JSON.

![Tela de temas](docs/fotos/temas.png)

### Atalhos

| Atalho | O que faz |
| --- | --- |
| `Cmd+S` | Salva o arquivo aberto |
| `Cmd+Shift+P` | Abre a lista de comandos |
| `` Ctrl+` `` | Abre um terminal novo |

![Lista de comandos](docs/fotos/comandos.png)

## Em andamento

- Fazer commit e enviar pela tela, com confirmação antes do envio.
- Trocar de branch clicando no nome dela, no topo.
- Pesquisa geral (arquivos, texto, comandos, branches e pull requests).
- Caminho do arquivo no topo do editor.
- Nova página do Grafo, com a mesma árvore do Histórico.

## Limites da versão atual

- Sem commit, push, merge ou troca de branch pela tela.
- Arquivos acima de 2 MB não abrem no editor.
- Sem pesquisa no projeto.

## Requisitos

- Node.js 20+ e npm
- Rust (via [rustup](https://rustup.rs))
- No macOS: Xcode Command Line Tools (`xcode-select --install`)
- Opcional: `gh` logado (`gh auth login`) para ver os pull requests
- Opcional: Claude Code instalado (`~/.local/bin/claude` ou no PATH) para abrir terminais com o Claude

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

## Filosofia

Cada função nova precisa responder: "isso é essencial para o fluxo de código ou é ruído?". Se for ruído, fica de fora.

## Licença

Ainda não definida.
