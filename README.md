# AgentWorks plugins

Plugins that connect Claude Code, Codex, Muse and Pi chats to
[AgentWorks](https://github.com/manishiitg/agentworks) (AgentBridge messaging).
This repository is generated from `plugins/` and the marketplace manifests in
the main repository on every change; send fixes there, not here.

```sh
claude plugin marketplace add manishiitg/agentworks-plugins
claude plugin install agentworks@agentworks

codex plugin marketplace add manishiitg/agentworks-plugins
codex plugin add agentworks-codex@agentworks

muse plugins marketplace add agentworks https://github.com/manishiitg/agentworks-plugins.git
muse plugins install agentworks-muse@agentworks
```

Grok Build (Cursor) needs no plugin: the AgentWorks Mac app sets it up, or run
`agentworks setup cursor`.

Already installed from the main repository? It keeps working. To switch to this
smaller source, remove the old marketplace and add this one (see each plugin's
README).
