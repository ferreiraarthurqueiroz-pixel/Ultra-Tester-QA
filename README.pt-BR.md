[English](README.md) · [Guia da CLI](docs/guide.md) · [Exemplos](docs/gallery/README.md) · [Roadmap](ROADMAP.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/art/dark.png">
  <img src="docs/art/light.png" width="100%" alt="Ultra Tester QA">
</picture>

[![QA](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/actions/workflows/ci.yml/badge.svg)](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA)](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/latest)
[![License](https://img.shields.io/github/license/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-24-387e39)](package.json)
[![Playwright](https://img.shields.io/github/package-json/dependency-version/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/@playwright/test?label=Playwright)](package.json)

# Ultra Tester QA

Teste uma aplicação web local no navegador mesmo sem uma suíte de testes. Veja falhas, bloqueios e as evidências de cada resultado. Use a CLI sozinha, com o Codex ou com o Claude Code (experimental).

**[Guia completo de instalação, configuração e uso](docs/setup.pt-BR.md)** · [Codex](docs/setup.pt-BR.md#codex) · [Claude Code](docs/setup.pt-BR.md#claude-code)

## Novidades da v0.7.0

Valide uma API JSON local de confiança com uma requisição GET. O mesmo contrato funciona em Node.js e Python. O relatório distingue campos ausentes, tipos incorretos e acesso bloqueado. [Guia da API](docs/guide.md#api-contracts)

~~~sh
ultra-qa api --url http://127.0.0.1:3000/api/user --require user.id:number --require user.name:string
~~~

## v0.6.0

Dez skills para Codex e Claude Code. O ciclo de correção agora gera uma prévia com aprovação, passa por revisão independente e retesta jornadas de edição, recarga e persistência em disco no adaptador Node. [Instalação do plugin e evidências](docs/v0.6-development.md)

## Auditoria de um marketplace

A [documentação do exemplo](demo/notes/Marketplace.md) diz que o vendedor pode editar e publicar produtos. O Ultra Tester QA abriu o catálogo no Chromium e encontrou **duas falhas**.

[![Editar estava desativado e Publicar não aparecia. Após a correção, o vendedor conseguiu salvar o novo título e publicar o item.](docs/gallery/seller-audit.pt-BR.svg)](docs/gallery/README.md#3-documentation-audit)

Após uma aprovação simulada, a ferramenta gerou um [plano de correção](docs/gallery/plan.md). O script da demonstração aplicou a [correção escrita para o exemplo](demo/seller.js). Um teste em Playwright confirmou que o novo título e a publicação persistiram após recarregar a página.

[Ver a demonstração](docs/gallery/README.md#3-documentation-audit) · [Conferir os resultados](docs/gallery/runs.md) · [Reproduzir localmente](docs/gallery/README.md)

## Por que usar o Ultra Tester QA?

O projeto pode compilar mesmo quando falta um botão. Um controle visível pode perder as alterações do usuário. A CLI registra o que o navegador observou e ajuda a identificar quais requisitos ainda precisam de testes.

## Funcionalidades

| Recurso | Estado | O que você pode verificar |
|---|---|---|
| Descoberta automática | Disponível | Controles, links, foco e layout nas páginas analisadas |
| Modos Standard e Ultra | Disponível | Testes funcionais, com casos de borda e repetição em contexto novo no Ultra |
| Suítes configuradas | Disponível | Verificações Playwright e critérios definidos pelo projeto |
| Integração com Claude Code | Experimental · v0.5.0 | Skill nativa, planejamento, análise visual e revisão das evidências |
| Integração com Codex | Opcional | Planejamento, revisão de evidências e skill local |
| Auditoria documental | Experimental | Comparação de requisitos com indícios no código e controles na tela |
| Correção de layout | Limitada | Prévia e reteste de CSS em HTML estático com autorização do responsável |

## Instalação e uso recomendado

**No seu projeto**, siga o [guia da v0.7.0](docs/setup.pt-BR.md) para validar o pacote, instalar as skills e configurar as permissões. Comece com Standard, repita em Ultra com capturas locais e peça uma revisão antes de aplicar correções.

| Agente | Exemplo de mensagem |
|---|---|
| [Codex](docs/setup.pt-BR.md#codex) | `$ultra-tester-qa teste ./site em Ultra com capturas locais, sem editar.` |
| [Claude Code](docs/setup.pt-BR.md#claude-code) | `/ultra-tester-qa teste ./site em Ultra com capturas locais, sem editar.` |

## Início rápido

Use Node.js 24 e npm no Windows ou Linux. O suporte ao macOS é experimental. Em um projeto existente, veja a [instalação pelo pacote](docs/guide.md#install-a-release).

```sh
git clone https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA.git
cd Ultra-Tester-QA
npm ci
npm run build
npx --no-install playwright install chromium --only-shell
node dist/cli.js doctor
node dist/cli.js test --project example --mode ultra
```

O resultado esperado é `PASSED` em três pares de fluxo e rodada. Para testar um servidor local confiável com rotas GET seguras, ajuste a porta abaixo.

```sh
node dist/cli.js test --url http://127.0.0.1:5173/ --mode ultra
```

## Como funciona

```mermaid
flowchart TD
    A[URL local ou HTML] --> B[Project Mapper]
    B --> C[Adaptive Orchestrator]
    C --> D[Testes no Chromium]
    E[Suítes Playwright] --> D
    D --> F[Evidências JSON e Markdown]
    G[Notas e código] --> H[Auditoria documental]
    H --> I[Revisão de perfil e resultado]
    F --> I
```

Os relatórios ficam em `.ultra-qa/runs/<id>/` na pasta de execução para testes automáticos e no projeto alvo para suítes configuradas. O código de saída 1 indica falha observada. O código 2 indica cobertura incompleta ou erro operacional.

## Auditoria documental

Use `audit --project DIR --vault NOTAS --focus marketplace --url URL` com a pasta autorizada do projeto. A ferramenta prioriza Markdown, links do Obsidian e referências do Graphify. O agente verifica o perfil de acesso e o comportamento antes de pedir autorização. [Fluxo e limites](docs/guide.md#check-documentation-against-a-running-project-experimental)

## Exemplos reais

Execute `npm run demo` neste repositório para reproduzir as [seis demonstrações](docs/gallery/README.md), incluindo uma falha de classificação do rótulo “Edit draft”. A aprovação é simulada em ambiente isolado. O código de referência implementa os controles ausentes.

### Wisp Leap · Antes e depois

Veja duas tentativas lado a lado. A primeira erra o portal. Na segunda, o personagem coleta as três estrelas e chega ao destino.

[![O mesmo lançamento no protótipo e na versão com cenário e animações. Clique para assistir.](docs/gallery/wisp-leap.png)](https://raw.githubusercontent.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/main/docs/gallery/wisp-leap.mp4)

**[Assistir à comparação · 10 s · MP4](https://raw.githubusercontent.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/main/docs/gallery/wisp-leap.mp4)**

O agente redesenhou o cenário e animou o personagem. O Ultra Tester QA v0.5.0 passou nas três rodadas de verificação da página em ambas as versões. O ciclo automático não precisou aplicar correções de CSS. Um script de gravação repetiu os mesmos movimentos do mouse e confirmou que a trajetória e a pontuação coincidiram nos 300 quadros.

## Benchmark

Execute `npm run benchmark`. No [formulário de teste](bench/RESULTS.md), o Standard detectou a falta de confirmação e o Ultra reproduziu o mesmo defeito pelo teclado. O resultado se limita a esse exemplo.

## Claude Code e Codex

Após compilar o projeto, abra o Claude Code no repositório e digite `/ultra-tester-qa teste o exemplo local confiável em modo ultra`. O [guia do Claude Code](docs/claude-code.md) explica como instalar a skill, autorizar o uso do modelo e reproduzir a comparação.

Após compilar, abra a pasta no Codex e peça `$ultra-tester-qa teste o exemplo local confiável em modo ultra`. Para levar a [skill](.agents/skills/ultra-tester-qa/SKILL.md) a outro projeto, copie a pasta dela para `.agents/skills/` e instale a CLI no projeto. [Planejamento e revisão](docs/guide.md#codex-assisted-planning)

## Roadmap

[Consulte os marcos](ROADMAP.md). O próximo marco amplia a cobertura de APIs e serviços. Antigravity e OpenCode estão previstos para a **v1.0.0**.

## Como contribuir

[Comece pela documentação](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/2) ou [relate uma falha reproduzível](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/issues/new/choose). Veja o [guia de contribuição](CONTRIBUTING.md).

## Segurança e privacidade

Use aplicações locais confiáveis, dados descartáveis e suítes revisadas. Scripts das páginas e testes executam código. Revise os relatórios antes de compartilhar. Os modos assistidos podem enviar evidências ao provedor selecionado. [Orientações de segurança](SECURITY.md)

## Licença

[MIT](LICENSE) · Projeto independente de código aberto.
