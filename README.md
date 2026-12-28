# AgentWorks plugins

Plugins that connect Claude Code, Codex, Muse and Pi chats to
[AgentWorks](https://agentworkshq.com) (AgentBridge messaging).
This repository is generated from `plugins/` and the marketplace manifests in
the main repository on every change; send fixes there, not here.

The plugins need the `agentworks` command. On macOS and Linux this line installs
it, signs you in and sets up the plugins for the apps you have. Put your
AgentWorks address, the one you open in your browser, in both places:

```sh
curl -fsSL 'https://YOUR-SERVER/api/downloads/cli/install-agentworks.sh' | sh -s -- --server 'https://YOUR-SERVER'
```

The AgentWorks Mac app does the same by itself.

If you have the command already, you can also add a plugin on its own:

```sh
claude plugin marketplace add manishiitg/agentworks-plugins
claude plugin install agentworks@agentworks

agentworks setup codex   # the plugin and its hooks; the Mac app does this by itself

muse plugins marketplace add agentworks https://github.com/manishiitg/agentworks-plugins.git
muse plugins install agentworks-muse@agentworks
```

Grok Build (Cursor) needs no plugin: the AgentWorks Mac app sets it up, or run
`agentworks setup cursor`.

Already installed from the main repository? It keeps working. To switch to this
smaller source, remove the old marketplace and add this one (see each plugin's
README).
