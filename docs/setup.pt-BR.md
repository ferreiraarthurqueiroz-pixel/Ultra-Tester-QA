[Início](../README.pt-BR.md) · [English](setup.md)

# Instale e use o Ultra Tester QA com Codex ou Claude Code

Comece pelo navegador local. Instale a skill no projeto para orientar o agente. Ative chamadas ao modelo só quando quiser planejamento ou revisão. Você pode usar um dos agentes ou os dois.

## 1. Instale a v0.6.0 no seu projeto

Use Node.js 24, npm e um diretório confiável no Windows ou Linux. O suporte ao macOS é experimental. Execute os comandos no PowerShell ou Bash. Se já compilou este repositório seguindo o README, pule a instalação e a cópia das skills. Use `node dist/cli.js` no lugar de `npx --no-install ultra-qa` nos exemplos.

Abra a pasta que contém o package.json do seu projeto. Para um projeto sem Node, crie uma pasta separada para QA e execute `npm init -y` nela. Se o aplicativo já usa outra versão fixa do Playwright, use essa pasta separada para preservar a versão atual.

```sh
node --version
npm --version
node -e "require('node:fs').accessSync('package.json');console.log(process.cwd())"
```

Baixe o [pacote da versão](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/download/v0.6.0/ultra-tester-qa-0.6.0.tgz) nessa pasta. Use o comando abaixo para conferir o pacote antes de instalar. Salve na mesma pasta o [SHA256SUMS](https://github.com/ferreiraarthurqueiroz-pixel/Ultra-Tester-QA/releases/download/v0.6.0/SHA256SUMS).

```sh
node -e "const f=require('node:fs'),h=require('node:crypto').createHash('sha256').update(f.readFileSync('ultra-tester-qa-0.6.0.tgz')).digest('hex');if(h!==f.readFileSync('SHA256SUMS','utf8').match(/^([a-fA-F0-9]{64})\s+\*?ultra-tester-qa-0\.6\.0\.tgz\s*$/m)?.[1]?.toLowerCase())throw Error('SHA-256 mismatch');console.log('SHA-256 OK')"
```

```sh
npm install --prefix . -D ./ultra-tester-qa-0.6.0.tgz @playwright/test@1.66.0
npx --no-install playwright install chromium --only-shell
npx --no-install ultra-qa doctor
npx --no-install ultra-qa test --project node_modules/ultra-tester-qa/example --mode ultra
```

Espere `executable: true` e um relatório PASSED com 3/3 verificações do cadastro. A dependência local exige o pacote no mesmo caminho relativo em instalações limpas. Baixe e confira o arquivo antes do npm ci na CI. Inclua .ultra-qa/ no .gitignore e mantenha os relatórios fora da pasta pública.

## 2. Configure a skill no projeto

Abra o agente na pasta onde você copiar a skill. Revise o SKILL.md antes. Os comandos preservam arquivos existentes. Reinicie a sessão após copiar. Se usar uma pasta separada para QA, abra essa pasta como workspace e informe o caminho ou a URL do aplicativo.

### Codex

Para usar as dez skills, instale o pacote de plugin pelo [guia da v0.6.0](v0.6-development.md). As instruções abaixo servem para instalar apenas a skill legada.

Instale e faça login no [Codex](https://developers.openai.com/codex/cli/). Copie a [skill do projeto](https://developers.openai.com/codex/skills/).

```sh
node -e "const fs=require('node:fs'),p='.agents/skills/ultra-tester-qa';fs.mkdirSync(p,{recursive:true});fs.copyFileSync('node_modules/ultra-tester-qa/'+p+'/SKILL.md',p+'/SKILL.md',fs.constants.COPYFILE_EXCL)"
```

Cole esta mensagem no agente, fora do shell do terminal.

```text
$ultra-tester-qa Mapeie meu app confiável em http://127.0.0.1:5173/ e rode Standard em até 3 páginas. Informe cobertura, IDs das evidências e bloqueios. Sem edições nem envio de capturas para análise externa.
```

Diagnóstico opcional da CLI do agente. Ele consulta o modelo configurado e pode consumir créditos.

```sh
codex --version
npx --no-install ultra-qa doctor --agents codex
```

### Claude Code

Para usar as dez skills, carregue o pacote de plugin pelo [guia da v0.6.0](v0.6-development.md). As instruções abaixo servem para instalar apenas a skill legada.

Instale e faça login no [Claude Code](https://code.claude.com/docs/en/setup). Copie a [skill do projeto](https://code.claude.com/docs/en/skills).

```sh
node -e "const fs=require('node:fs'),p='.claude/skills/ultra-tester-qa';fs.mkdirSync(p,{recursive:true});fs.copyFileSync('node_modules/ultra-tester-qa/'+p+'/SKILL.md',p+'/SKILL.md',fs.constants.COPYFILE_EXCL)"
```

Cole esta mensagem no agente, fora do shell do terminal.

```text
/ultra-tester-qa Mapeie meu app confiável em http://127.0.0.1:5173/ e rode Standard em até 3 páginas. Informe cobertura, IDs das evidências e bloqueios. Sem edições nem envio de capturas para análise externa.
```

Diagnóstico opcional da CLI do agente. Ele consulta o modelo configurado e pode consumir créditos.

```sh
claude --version
npx --no-install ultra-qa doctor --agents claude
```

Substitua a URL pelo endereço do aplicativo em execução antes de enviar o pedido. A skill orienta o agente principal, que pode receber contexto e saídas de ferramentas. A CLI só abre sessões extras do modelo com opções explícitas de provedor. Use a autenticação do próprio provedor para as credenciais.

## 3. Escolha o alvo e faça a primeira verificação

**Aplicativo em execução.** Inicie o servidor de desenvolvimento. Use uma URL HTTP local confiável com porta explícita, dados fictícios e rotas GET seguras. Os scripts da página executam até durante o mapeamento da URL. Ajuste a porta nos comandos.

```sh
npx --no-install ultra-qa scan --url http://127.0.0.1:5173/ --max-pages 3
npx --no-install ultra-qa test --url http://127.0.0.1:5173/ --max-pages 3 --mode standard
npx --no-install ultra-qa test --url http://127.0.0.1:5173/ --max-pages 3 --mode ultra --visual local
```

**HTML estático.** Troque ./site pela pasta com seus arquivos HTML. Não é preciso escrever testes. Standard executa a rodada funcional. Ultra acrescenta casos extremos e verificação. O modo visual local em Ultra salva capturas de 1280×800 e 375×812.

```sh
npx --no-install ultra-qa scan --project ./site
npx --no-install ultra-qa test --project ./site --auto --mode ultra --visual local
```

**Suítes Playwright existentes.** Revise a [configuração de exemplo](../example/ultra-qa.config.json) e os três arquivos de suíte. Associe os IDs dos fluxos às suas verificações e rode `npx --no-install ultra-qa test --project ./site --mode ultra`. Execute apenas código revisado. Com `--auto` a descoberta substitui a suíte configurada.

## 4. Ative o planejamento e a revisão visual

Escolha uma linha. Comece com um worker. Aumente para dois ou três para distribuir os fluxos elegíveis. Os planejadores recebem contagens e identificadores derivados por hash. Ultra inclui uma revisão separada das evidências estruturadas. Uma falha do provedor não provoca troca automática de conta.

```sh
npx --no-install ultra-qa test --project ./site --auto --mode ultra --workers 1 --agents codex --visual local
npx --no-install ultra-qa test --project ./site --auto --mode ultra --workers 1 --agents claude --visual local
```

Para um app em execução, substitua `--project ./site` por `--url http://127.0.0.1:5173/`. Só após autorizar o envio de todo o conteúdo visível, troque `--visual local` por `--visual codex` ou `--visual claude`. Marque elementos sensíveis com `data-qa-private`. Evite dados pessoais reais.

## 5. Leia as evidências

Troque UUID pelo ID do teste. Execute na pasta original. Para suítes configuradas, acrescente `--project ./site` apontando para a raiz da suíte. Para testes automáticos, use a pasta de onde chamou a CLI.

```sh
npx --no-install ultra-qa report --run UUID --format markdown
npx --no-install ultra-qa report --run UUID --format json
```

Leia .ultra-qa/runs/UUID/report.md e report.json. Nos testes, saída 0 indica sucesso nas verificações medidas, 1 indica falha observada e 2 indica cobertura incompleta ou erro operacional. Confira a cobertura, os IDs das falhas, os testes ignorados e as limitações da revisão. Verifique jogabilidade, permissões e persistência separadamente.

## 6. Audite, aprove e teste novamente

Use uma pasta de código confiável e, se necessário, uma pasta de notas autorizada. Omita --vault se a documentação estiver no projeto. Sem --url o comportamento em execução fica sem verificação. Leia audit.md e audit.json. Confirme o perfil do usuário e o resultado real antes de propor uma correção.

```sh
npx --no-install ultra-qa audit --project ./app --vault ./notes --focus marketplace --url http://127.0.0.1:5173/
```

Após aprovação do responsável, repita o comando com `--run UUID --approve-gap AREA_ID` para gerar plan.md. Use os IDs da auditoria original e da área. Após implementar, repita com apenas `--run UUID` e compare os resultados. Se o escopo mudar, audite e confirme de novo.

Para rótulos cortados ou contêineres largos em HTML estático, simule a correção em memória numa cópia descartável. Confira comparison.md e as capturas.

```sh
npx --no-install ultra-qa improve --project ./site --preview
```

Só após obter PREVIEW_READY e autorização explícita para escrever, use o ID da prévia abaixo. Preserve o diretório e o conteúdo originais até retomar. Confira o diff e original.html.bak antes de implantar.

```sh
npx --no-install ultra-qa resume --project ./site --run UUID --apply
npx --no-install ultra-qa test --project ./site --auto --mode ultra --visual local
```

## 7. Problemas comuns e remoção

- **Skill ausente** — Confira a raiz do projeto, o SKILL.md copiado e a reinicialização da sessão. EEXIST protege a cópia anterior. Compare as versões antes de substituí-la.
- **Navegador bloqueado** — Repita a instalação do Chromium e o doctor com a mesma conta.
- **Agente indisponível** — Confira PATH, login, cota e acesso ao modelo. Para Claude Code, veja [seleção de modelo e permissões no Windows](claude-code.md). O navegador funciona sem --agents.
- **Remoção** — Remova apenas as pastas das skills que copiou, rode `npm uninstall --prefix . ultra-tester-qa` e reinicie o agente. Preserve dependências compartilhadas do Playwright. Revise os relatórios locais antes de compartilhar ou excluir.

[CLI](guide.md) · [Security](../SECURITY.md) · [Gallery](gallery/README.md)
