const vscode = require('vscode');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const EXTENSION_ID = 'baky.baky-ai-local';
const PARTICIPANT_ID = 'baky.baky-ai-local';
const VENDOR_ID = 'baky-local';
const PREFERRED_MODELS = ['qwen2.5-coder:7b', 'qwen2.5:1.5b'];
const FALLBACK_FAMILY = 'qwen2.5';
const DEFAULT_CONTEXT_TOKENS = 32768;
const DEFAULT_OUTPUT_TOKENS = 8192;
const MAX_READ_LINES = 400;
const MAX_REFERENCE_CHARS = 4000;
const MAX_LIST_ENTRIES = 200;
const MAX_LIST_DEPTH = 4;
const MAX_SEARCH_RESULTS = 40;
const MAX_DIRECTORY_FILES = 20;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_DIRECTORY_LINES_PER_FILE = 120;
const MAX_RAW_TOOL_ECHO_RETRIES = 2;
const MAX_LM_PROVIDER_RECOVERY_RETRIES = 1;
const MAX_REQUIRED_TOOL_RETRIES = 1;
const MODEL_CACHE_TTL_MS = 15000;
const FAST_PATH_PROMPT_MAX_CHARS = 220;
const OLLAMA_START_TIMEOUT_MS = 30000;
const OLLAMA_RESTART_DELAY_MS = 750;
const OLLAMA_ONBOARDING_DELAY_MS = 600;
const OLLAMA_DOWNLOAD_URL = 'https://ollama.com/';
const OLLAMA_SETUP_REQUIRED_MARKDOWN = `**"🛑 Stop. You forgot to install Ollama and an AI model. 🤖
You cannot code without Ollama and an AI model.
👉 Please download Ollama here: https://ollama.com/
⚙️ Then click on 'Other Models', choose your model, and add the path to it.
✅ Thank you."**`;

const RECOMMENDED_INSTALL_MODELS = [
	{
		tag: 'deepseek-coder:6.7b',
		label: 'DeepSeek Coder 6.7B',
		detail: 'deepseek-coder:6.7b | 4.1 GB | good for mid-range PCs'
	},
	{
		tag: 'deepseek-coder:33b',
		label: 'DeepSeek Coder 33B',
		detail: 'deepseek-coder:33b | 24 GB | strong local coding model'
	},
	{
		tag: 'gpt-oss:120b',
		label: 'GPT OSS 120B',
		detail: 'gpt-oss:120b | 65 GB | very heavy model for powerful PCs'
	}
];

const LIST_WORKSPACE_TOOL = 'baky_list_workspace';
const READ_FILE_TOOL = 'baky_read_file';
const WRITE_FILE_TOOL = 'baky_write_file';
const CREATE_DIRECTORY_TOOL = 'baky_create_directory';
const SEARCH_WORKSPACE_TOOL = 'baky_search_workspace';
const READ_DIRECTORY_TOOL = 'baky_read_directory';
const REPO_OVERVIEW_TOOL = 'baky_repo_overview';
const READ_DIAGNOSTICS_TOOL = 'baky_read_diagnostics';
const RUN_WORKSPACE_APP_TOOL = 'baky_run_workspace_app';

const ALWAYS_ON_TOOL_NAMES = new Set([
	LIST_WORKSPACE_TOOL,
	READ_FILE_TOOL,
	WRITE_FILE_TOOL,
	CREATE_DIRECTORY_TOOL,
	SEARCH_WORKSPACE_TOOL,
	READ_DIRECTORY_TOOL,
	REPO_OVERVIEW_TOOL,
	READ_DIAGNOSTICS_TOOL,
	RUN_WORKSPACE_APP_TOOL
]);

const CORE_AGENT_TOOL_NAMES = new Set([
	'run_in_terminal',
	'await_terminal',
	'get_terminal_output',
	'kill_terminal',
	'create_and_run_task',
	'get_task_output',
	'run_task'
]);

const WORKSPACE_PATH_TOOL_NAMES = new Set([
	LIST_WORKSPACE_TOOL,
	READ_FILE_TOOL,
	WRITE_FILE_TOOL,
	CREATE_DIRECTORY_TOOL,
	SEARCH_WORKSPACE_TOOL,
	READ_DIRECTORY_TOOL,
	REPO_OVERVIEW_TOOL,
	READ_DIAGNOSTICS_TOOL,
	RUN_WORKSPACE_APP_TOOL
]);

const TOOL_NAME_ALIASES = new Map([
	['browsedir', READ_DIRECTORY_TOOL],
	['browse_dir', READ_DIRECTORY_TOOL],
	['browse-directory', READ_DIRECTORY_TOOL],
	['browsefolder', READ_DIRECTORY_TOOL],
	['browse_folder', READ_DIRECTORY_TOOL],
	['read_directory', READ_DIRECTORY_TOOL],
	['read_dir', READ_DIRECTORY_TOOL],
	['readdir', READ_DIRECTORY_TOOL],
	['readfolder', READ_DIRECTORY_TOOL],
	['read_folder', READ_DIRECTORY_TOOL],
	['listdir', LIST_WORKSPACE_TOOL],
	['list_dir', LIST_WORKSPACE_TOOL],
	['listdirectory', LIST_WORKSPACE_TOOL],
	['list_directory', LIST_WORKSPACE_TOOL],
	['listfolder', LIST_WORKSPACE_TOOL],
	['list_folder', LIST_WORKSPACE_TOOL],
	['readfile', READ_FILE_TOOL],
	['read_file', READ_FILE_TOOL],
	['openfile', READ_FILE_TOOL],
	['open_file', READ_FILE_TOOL],
	['catfile', READ_FILE_TOOL],
	['cat_file', READ_FILE_TOOL],
	['writefile', WRITE_FILE_TOOL],
	['write_file', WRITE_FILE_TOOL],
	['createfile', WRITE_FILE_TOOL],
	['create_file', WRITE_FILE_TOOL],
	['savefile', WRITE_FILE_TOOL],
	['save_file', WRITE_FILE_TOOL],
	['mkdir', CREATE_DIRECTORY_TOOL],
	['makedir', CREATE_DIRECTORY_TOOL],
	['make_dir', CREATE_DIRECTORY_TOOL],
	['createfolder', CREATE_DIRECTORY_TOOL],
	['create_folder', CREATE_DIRECTORY_TOOL],
	['createdirectory', CREATE_DIRECTORY_TOOL],
	['create_directory', CREATE_DIRECTORY_TOOL],
	['searchfiles', SEARCH_WORKSPACE_TOOL],
	['search_files', SEARCH_WORKSPACE_TOOL],
	['searchcode', SEARCH_WORKSPACE_TOOL],
	['search_code', SEARCH_WORKSPACE_TOOL],
	['grep', SEARCH_WORKSPACE_TOOL],
	['findincode', SEARCH_WORKSPACE_TOOL],
	['repooverview', REPO_OVERVIEW_TOOL],
	['repo_overview', REPO_OVERVIEW_TOOL],
	['repositoryoverview', REPO_OVERVIEW_TOOL],
	['repository_overview', REPO_OVERVIEW_TOOL],
	['projectoverview', REPO_OVERVIEW_TOOL],
	['project_overview', REPO_OVERVIEW_TOOL],
	['diagnostics', READ_DIAGNOSTICS_TOOL],
	['read_diagnostics', READ_DIAGNOSTICS_TOOL],
	['problems', READ_DIAGNOSTICS_TOOL],
	['problem_list', READ_DIAGNOSTICS_TOOL],
	['errors', READ_DIAGNOSTICS_TOOL],
	['runapp', RUN_WORKSPACE_APP_TOOL],
	['run_app', RUN_WORKSPACE_APP_TOOL],
	['startapp', RUN_WORKSPACE_APP_TOOL],
	['start_app', RUN_WORKSPACE_APP_TOOL],
	['launchapp', RUN_WORKSPACE_APP_TOOL],
	['launch_app', RUN_WORKSPACE_APP_TOOL]
]);

let cachedOllamaModels;
let cachedOllamaModelsExpiresAt = 0;
let activeToolInvocationToken;
let pendingOllamaRecovery;
let extensionContext;
let hasShownOllamaOnboardingThisSession = false;
let pendingBakyAiOnboarding;
const activeWorkspaceRuns = new Map();
const languageModelChangeEmitter = new vscode.EventEmitter();

function activate(context) {
	extensionContext = context;
	const output = vscode.window.createOutputChannel('Baky AI Local');
	context.subscriptions.push(output);
	registerWorkspaceTools(context, output);
	registerModelManagementCommands(context, output);

	const participant = vscode.chat.createChatParticipant(PARTICIPANT_ID, (request, chatContext, stream, token) => {
		return handleChatRequest(request, chatContext, stream, token, output);
	});
	participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'icon.png');
	participant.helpTextPrefix = 'Local Baky AI on this PC. No cloud sign-in.';
	participant.additionalWelcomeMessage = new vscode.MarkdownString('Local Baky AI is running through Ollama on this PC.');
	context.subscriptions.push(participant);

	context.subscriptions.push(languageModelChangeEmitter);
	context.subscriptions.push(vscode.lm.registerLanguageModelChatProvider(VENDOR_ID, {
		onDidChangeLanguageModelChatInformation: languageModelChangeEmitter.event,
		async provideLanguageModelChatInformation(_options, token) {
			const models = await listOllamaModels(output, token);
			if (!models.length) {
				return [];
			}

			const preferred = await resolvePreferredModel(output, token);
			const preferredName = preferred?.name || '';
			const orderedModels = [...models].sort((left, right) => {
				if (left.name === preferredName) {
					return -1;
				}
				if (right.name === preferredName) {
					return 1;
				}
				return left.name.localeCompare(right.name);
			});

			return orderedModels.map(model => ({
				id: model.name,
				name: model.name,
				family: model.family,
				version: model.version,
				tooltip: `Local Ollama model | ${model.name}`,
				detail: formatProviderModelDetail(model),
				maxInputTokens: DEFAULT_CONTEXT_TOKENS,
				maxOutputTokens: DEFAULT_OUTPUT_TOKENS,
				isDefault: model.name === preferredName,
				isUserSelectable: true,
				category: { label: 'Local', order: 0 },
				capabilities: {
					toolCalling: true
				}
			}));
		},
		async provideLanguageModelChatResponse(model, messages, options, progress, token) {
			await streamOllamaChat(model.id, messages, options, progress, token, output);
		},
		async provideTokenCount(_model, value, _token) {
			const text = typeof value === 'string' ? value : flattenMessageContent(value.content);
			return Math.max(1, Math.ceil(text.length / 4));
		}
	}));

	queueBakyAiOnboarding(output).catch(error => {
		output.appendLine(`[onboarding] ${toErrorMessage(error)}`);
	});
}

function registerWorkspaceTools(context, output) {
	context.subscriptions.push(vscode.lm.registerTool(LIST_WORKSPACE_TOOL, {
		async invoke(options, token) {
			const listing = await listWorkspaceEntries(options.input, token);
			output.appendLine(`[tool:${LIST_WORKSPACE_TOOL}] ${listing.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(listing.text)
			]);
		},
		async prepareInvocation(options) {
			const pathLabel = getDisplayPath(options.input?.path);
			return {
				invocationMessage: `Listing workspace at ${pathLabel}`
			};
		}
	}));

	context.subscriptions.push(vscode.lm.registerTool(READ_FILE_TOOL, {
		async invoke(options, token) {
			const result = await readWorkspaceFile(options.input, token);
			output.appendLine(`[tool:${READ_FILE_TOOL}] ${result.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(result.text)
			]);
		},
		async prepareInvocation(options) {
			return {
				invocationMessage: `Reading ${getDisplayPath(options.input?.path)}`
			};
		}
	}));

	context.subscriptions.push(vscode.lm.registerTool(WRITE_FILE_TOOL, {
		async invoke(options, token) {
			const result = await writeWorkspaceFile(options.input, token);
			output.appendLine(`[tool:${WRITE_FILE_TOOL}] ${result.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(result.text)
			]);
		},
		async prepareInvocation(options) {
			const pathLabel = getDisplayPath(options.input?.path);
			const content = typeof options.input?.content === 'string' ? options.input.content : '';
			const target = resolveWorkspaceTarget(options.input?.path);
			const exists = await pathExists(target.uri);
			const overwrite = options.input?.overwrite === true;

			return {
				invocationMessage: exists ? `Updating ${pathLabel}` : `Creating ${pathLabel}`,
				...(exists && overwrite ? {
					confirmationMessages: {
						title: 'Overwrite file?',
						message: `Baky AI wants to replace the contents of \`${pathLabel}\` (${content.length} characters).`
					}
				} : {})
			};
		}
	}));

	context.subscriptions.push(vscode.lm.registerTool(CREATE_DIRECTORY_TOOL, {
		async invoke(options, token) {
			const result = await createWorkspaceDirectory(options.input, token);
			output.appendLine(`[tool:${CREATE_DIRECTORY_TOOL}] ${result.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(result.text)
			]);
		},
		async prepareInvocation(options) {
			return {
				invocationMessage: `Creating folder ${getDisplayPath(options.input?.path)}`
			};
		}
	}));

	context.subscriptions.push(vscode.lm.registerTool(SEARCH_WORKSPACE_TOOL, {
		async invoke(options, token) {
			const result = await searchWorkspace(options.input, token);
			output.appendLine(`[tool:${SEARCH_WORKSPACE_TOOL}] ${result.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(result.text)
			]);
		},
		async prepareInvocation(options) {
			return {
				invocationMessage: `Searching workspace for ${JSON.stringify(options.input?.query || '')}`
			};
		}
	}));

	context.subscriptions.push(vscode.lm.registerTool(READ_DIRECTORY_TOOL, {
		async invoke(options, token) {
			const result = await readDirectoryText(options.input, token);
			output.appendLine(`[tool:${READ_DIRECTORY_TOOL}] ${result.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(result.text)
			]);
		},
		async prepareInvocation(options) {
			return {
				invocationMessage: `Reading code folder ${getDisplayPath(options.input?.path)}`
			};
		}
	}));

	context.subscriptions.push(vscode.lm.registerTool(REPO_OVERVIEW_TOOL, {
		async invoke(options, token) {
			const result = await getRepositoryOverview(options.input, token);
			output.appendLine(`[tool:${REPO_OVERVIEW_TOOL}] ${result.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(result.text)
			]);
		},
		async prepareInvocation(options) {
			return {
				invocationMessage: `Scanning repository overview for ${getDisplayPath(options.input?.path)}`
			};
		}
	}));

	context.subscriptions.push(vscode.lm.registerTool(READ_DIAGNOSTICS_TOOL, {
		async invoke(options, token) {
			const result = await readWorkspaceDiagnostics(options.input, token);
			output.appendLine(`[tool:${READ_DIAGNOSTICS_TOOL}] ${result.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(result.text)
			]);
		},
		async prepareInvocation(options) {
			return {
				invocationMessage: `Reading IDE problems for ${getDisplayPath(options.input?.path)}`
			};
		}
	}));

	context.subscriptions.push(vscode.lm.registerTool(RUN_WORKSPACE_APP_TOOL, {
		async invoke(options, token) {
			const result = await runWorkspaceApp(options.input, token, output);
			output.appendLine(`[tool:${RUN_WORKSPACE_APP_TOOL}] ${result.summary}`);
			return new vscode.LanguageModelToolResult([
				new vscode.LanguageModelTextPart(result.text)
			]);
		},
		async prepareInvocation(options) {
			return {
				invocationMessage: `Running workspace app for ${getDisplayPath(options.input?.path)}`
			};
		}
	}));
}

function registerModelManagementCommands(context, output) {
	context.subscriptions.push(vscode.commands.registerCommand('bakyAI.setupAI', async () => {
		await showBakyAiOnboarding(output, { force: true, skipDelay: true });
	}));
	context.subscriptions.push(vscode.commands.registerCommand('bakyAI.showInstalledModels', async () => {
		await showInstalledModels(output);
	}));
	context.subscriptions.push(vscode.commands.registerCommand('bakyAI.changeModelsPath', async () => {
		await changeModelsFolder(output);
	}));
	context.subscriptions.push(vscode.commands.registerCommand('bakyAI.switchModel', async () => {
		await switchPreferredModel(output);
	}));
	context.subscriptions.push(vscode.commands.registerCommand('bakyAI.installModel', async () => {
		await installModelFromUserInput(output);
	}));
	context.subscriptions.push(vscode.commands.registerCommand('bakyAI.manageModels', async () => {
		await showModelLibrary(output);
	}));
}

async function handleChatRequest(request, chatContext, stream, token, output) {
	if (request.command === 'model') {
		let model;
		try {
			model = await resolvePreferredModel(output, token);
		} catch (error) {
			void queueBakyAiOnboarding(output, { skipDelay: true });
			const message = getOllamaSetupMessageForError(error);
			stream.markdown(message);
			return { errorDetails: { message } };
		}
		if (!model) {
			void queueBakyAiOnboarding(output, { skipDelay: true });
			const message = getOllamaSetupRequiredMessage();
			stream.markdown(message);
			return { errorDetails: { message } };
		}

		stream.markdown(`Aktivny lokalny model je \`${model.name}\`${formatModelMetaSuffix(model)}.`);
		return { metadata: { model: model.name } };
	}

	if (request.command === 'models') {
		let models;
		try {
			models = await listOllamaModels(output, token);
		} catch (error) {
			void queueBakyAiOnboarding(output, { skipDelay: true });
			const message = getOllamaSetupMessageForError(error);
			stream.markdown(message);
			return { errorDetails: { message } };
		}
		const preferredName = getConfiguredPreferredModel();
		if (!models.length) {
			void queueBakyAiOnboarding(output, { skipDelay: true });
			const message = getOllamaSetupRequiredMessage();
			stream.markdown(message);
			return { errorDetails: { message } };
		}
		stream.markdown([
			'**Nainstalovane modely**',
			...models.map(model => `- \`${model.name}\`${model.name === preferredName ? ' [active]' : ''}${formatModelMetaSuffix(model)}`)
		].join('\n'));
		return { metadata: { models: models.length } };
	}

	if (request.command === 'switch-model') {
		const model = await switchPreferredModel(output);
		if (!model) {
			stream.markdown('Prepnutie modelu bolo zrusene.');
			return { metadata: { cancelled: true } };
		}
		stream.markdown(`Baky AI teraz preferuje model \`${model.name}\`.`);
		return { metadata: { model: model.name } };
	}

	if (request.command === 'install-model') {
		const model = await installModelFromUserInput(output);
		if (!model) {
			stream.markdown('Instalacia modelu bola zrusena.');
			return { metadata: { cancelled: true } };
		}
		stream.markdown(`Model \`${model.name}\` je nainstalovany a pripraveny pre Baky AI.`);
		return { metadata: { model: model.name } };
	}

	let model = request.model;
	if (!model || model.vendor !== VENDOR_ID) {
		let preferred;
		try {
			preferred = await resolvePreferredModel(output, token);
		} catch (error) {
			void queueBakyAiOnboarding(output, { skipDelay: true });
			const message = getOllamaSetupMessageForError(error);
			stream.markdown(message);
			return { errorDetails: { message } };
		}
		if (preferred) {
			const matches = await vscode.lm.selectChatModels({ vendor: VENDOR_ID, id: preferred.name });
			model = matches[0];
		}
	}

	if (!model) {
		void queueBakyAiOnboarding(output, { skipDelay: true });
		const message = getOllamaSetupRequiredMessage();
		stream.markdown(message);
		return { errorDetails: { message } };
	}

	const availableTools = collectAvailableTools(request);
	const history = buildConversationHistory(chatContext);
	const systemPrompt = buildSystemPrompt(request, availableTools);
	const requestFlags = {
		actionRequest: looksLikeActionRequest(request),
		runRequest: looksLikeRunRequest(request),
		diagnosticsRequest: looksLikeDiagnosticsRequest(request),
		fileEditRequest: looksLikeFileEditRequest(request),
		executionRequest: looksLikeExecutionWorkflowRequest(request)
	};
	if (systemPrompt) {
		history.unshift(createSystemMessage(systemPrompt));
	}
	history.push(vscode.LanguageModelChatMessage.User(await buildUserPrompt(request)));

	const previousToolInvocationToken = activeToolInvocationToken;
	activeToolInvocationToken = request.toolInvocationToken;
	try {
		await runConversationLoop(model, history, availableTools, request.toolInvocationToken, stream, token, output, requestFlags);
		return { metadata: { model: model.id } };
	} catch (error) {
		if (isAbortError(error) || token?.isCancellationRequested) {
			output.appendLine('[request] cancelled');
			return { metadata: { model: model.id, cancelled: true } };
		}

		output.appendLine(`[request] ${String(error?.stack || error)}`);
		void queueBakyAiOnboarding(output, { skipDelay: true });
		const message = getOllamaSetupMessageForError(error);
		stream.markdown(message);
		return { errorDetails: { message } };
	} finally {
		activeToolInvocationToken = previousToolInvocationToken;
	}
}

async function runConversationLoop(model, messages, tools, toolInvocationToken, stream, token, output, requestFlags = {}) {
	let rawToolEchoRetries = 0;
	let requiredToolRetries = 0;
	for (;;) {
		const forceToolUse = shouldForceToolUse(requestFlags, tools);
		const requestOptions = tools.length ? {
			justification: 'Run the local Baky AI model for the user chat request.',
			tools,
			toolMode: forceToolUse ? vscode.LanguageModelChatToolMode.Required : vscode.LanguageModelChatToolMode.Auto
		} : {
			justification: 'Run the local Baky AI model for the user chat request.'
		};

		const response = await model.sendRequest(messages, requestOptions, token);
		const assistantParts = [];
		const toolCalls = [];
		const textChunks = [];

		for await (const part of response.stream) {
			if (part instanceof vscode.LanguageModelTextPart) {
				assistantParts.push(part);
				if (part.value) {
					textChunks.push(part.value);
				}
				continue;
			}

			if (part instanceof vscode.LanguageModelToolCallPart) {
				assistantParts.push(part);
				toolCalls.push(part);
			}
		}

		if (!toolCalls.length) {
			const fallbackToolCalls = extractToolCallsFromText(textChunks.join(''), tools);
			if (fallbackToolCalls.length) {
				output.appendLine(`[tool-fallback] parsed raw tool JSON for ${fallbackToolCalls.map(call => call.name).join(', ')}`);
				assistantParts.length = 0;
				for (const fallbackToolCall of fallbackToolCalls) {
					const part = new vscode.LanguageModelToolCallPart(randomUUID(), fallbackToolCall.name, fallbackToolCall.input);
					assistantParts.push(part);
					toolCalls.push(part);
				}
			}
		}

		const combinedText = textChunks.join('').trim();
		if (!toolCalls.length && combinedText && shouldSuppressRawToolEcho(combinedText) && rawToolEchoRetries < MAX_RAW_TOOL_ECHO_RETRIES) {
			rawToolEchoRetries += 1;
			output.appendLine(`[tool-fallback] suppressed raw tool echo, retry ${rawToolEchoRetries}`);
			messages.push(vscode.LanguageModelChatMessage.User(
				'Do not output raw tool requests, raw tool responses, raw search listings, <tool_request> blocks, <tool_response> blocks, or copied file dumps. ' +
				'Summarize what the tool output means in plain language, continue exploring the repository if needed, and only then answer the user.'
			));
			continue;
		}

		if (!toolCalls.length && forceToolUse && combinedText && requiredToolRetries < MAX_REQUIRED_TOOL_RETRIES) {
			requiredToolRetries += 1;
			output.appendLine(`[tool-fallback] model described commands instead of using tools, retry ${requiredToolRetries}`);
			messages.push(vscode.LanguageModelChatMessage.User(
				requestFlags.fileEditRequest
					? 'Do not output PowerShell commands, terminal steps, npm commands, or manual IDE instructions for file edits. ' +
						'Use baky_read_file, baky_write_file, baky_create_directory, baky_read_directory, baky_search_workspace, or baky_repo_overview now. ' +
						'Only use terminal tools when the user explicitly asked to run, build, install, or test something.'
					: 'Do not describe shell commands or manual IDE steps. Use the available tools now. ' +
						'If the user asked to run, start, build, install, test, debug, or modify the project, call the appropriate tool first and then report the actual result.'
			));
			continue;
		}

		if (!toolCalls.length) {
			for (const chunk of textChunks) {
				if (chunk) {
					stream.markdown(chunk);
				}
			}
		}

		if (toolCalls.length) {
			rawToolEchoRetries = 0;
			requiredToolRetries = 0;
		}

		if (!assistantParts.length) {
			assistantParts.push(new vscode.LanguageModelTextPart(''));
		}

		messages.push(vscode.LanguageModelChatMessage.Assistant(assistantParts));

		if (!toolCalls.length) {
			return;
		}

		const toolResults = [];
		for (const toolCall of toolCalls) {
			const result = await vscode.lm.invokeTool(toolCall.name, {
				input: normalizeToolCallInput(toolCall.name, toolCall.input),
				toolInvocationToken
			}, token);
			toolResults.push(new vscode.LanguageModelToolResultPart(toolCall.callId, result.content));
		}

		messages.push(vscode.LanguageModelChatMessage.User(toolResults));
	}
}

function shouldForceToolUse(requestFlags, tools) {
	if (!Array.isArray(tools) || !tools.length) {
		return false;
	}

	const toolNames = new Set(tools.map(tool => tool.name));
	const hasWorkspaceFileTools = hasAnyTool(toolNames, [
		READ_FILE_TOOL,
		WRITE_FILE_TOOL,
		CREATE_DIRECTORY_TOOL,
		SEARCH_WORKSPACE_TOOL,
		READ_DIRECTORY_TOOL,
		REPO_OVERVIEW_TOOL
	]);
	if (requestFlags.fileEditRequest && hasWorkspaceFileTools) {
		return true;
	}

	const hasExecutionTools = hasAnyTool(toolNames, CORE_AGENT_TOOL_NAMES);
	if (requestFlags.runRequest && hasExecutionTools) {
		return true;
	}

	if (requestFlags.diagnosticsRequest && toolNames.has(READ_DIAGNOSTICS_TOOL)) {
		return true;
	}

	if (requestFlags.actionRequest) {
		return true;
	}

	return false;
}

function hasAnyTool(toolNames, candidateNames) {
	for (const name of candidateNames) {
		if (toolNames.has(name)) {
			return true;
		}
	}
	return false;
}

function collectAvailableTools(request) {
	const availableByName = new Map(vscode.lm.tools.map(tool => [tool.name, tool]));
	const selectedStates = getSelectedToolStates(request.tools);
	const requestedNames = new Set([
		...getToolReferenceNames(request.toolReferences),
		...getToolReferenceNames(request.modeInstructions2?.toolReferences)
	]);
	const toolNames = new Set();
	const actionRequest = looksLikeActionRequest(request);
	const executionRequest = looksLikeExecutionWorkflowRequest(request);
	const directContextAnswerRequest = looksLikeDirectContextAnswerRequest(request) || looksLikeAttachedContextOnlyRequest(request);
	const workspaceToolRequest = shouldEnableWorkspaceTools(request, requestedNames, selectedStates, actionRequest);

	if (workspaceToolRequest) {
		for (const name of ALWAYS_ON_TOOL_NAMES) {
			toolNames.add(name);
		}
	}

	for (const name of requestedNames) {
		toolNames.add(name);
	}

	for (const [name, enabled] of selectedStates) {
		if (!enabled) {
			continue;
		}

		if (requestedNames.has(name)) {
			toolNames.add(name);
			continue;
		}

		if (!directContextAnswerRequest && executionRequest && CORE_AGENT_TOOL_NAMES.has(name)) {
			toolNames.add(name);
		}
	}

	if (actionRequest && executionRequest && !directContextAnswerRequest) {
		for (const name of CORE_AGENT_TOOL_NAMES) {
			if (selectedStates.get(name) !== false) {
				toolNames.add(name);
			}
		}
	}

	return Array.from(toolNames)
		.map(name => availableByName.get(name))
		.filter(Boolean)
		.map(tool => ({
			name: tool.name,
			description: tool.description,
			inputSchema: tool.inputSchema
		}));
}

function shouldEnableWorkspaceTools(request, requestedNames, selectedStates, actionRequest) {
	if (requestedNames.size > 0) {
		return true;
	}

	if (looksLikeDirectContextAnswerRequest(request) || looksLikeAttachedContextOnlyRequest(request)) {
		return false;
	}

	if (looksLikeRepositoryInspectionRequest(request) || looksLikeWorkspaceInspectionRequest(request)) {
		return true;
	}

	if (looksLikeDiagnosticsRequest(request) || looksLikeRunRequest(request)) {
		return true;
	}

	if (actionRequest && !(looksLikeDirectContextAnswerRequest(request) || looksLikeAttachedContextOnlyRequest(request))) {
		return true;
	}

	return false;
}

function getSelectedToolStates(requestTools) {
	const states = new Map();
	if (!(requestTools instanceof Map)) {
		return states;
	}

	for (const [tool, enabled] of requestTools) {
		if (tool?.name) {
			states.set(tool.name, enabled === true);
		}
	}

	return states;
}

function getToolReferenceNames(toolReferences) {
	if (!Array.isArray(toolReferences)) {
		return [];
	}

	return toolReferences
		.map(reference => reference?.name)
		.filter(name => typeof name === 'string' && name.length > 0);
}

function buildSystemPrompt(request, tools) {
	const workspaceState = vscode.workspace.workspaceFolders?.length
		? `Workspace roots: ${vscode.workspace.workspaceFolders.map(folder => folder.name).join(', ')}.`
		: 'No workspace folder is currently open.';
	const modeName = request.modeInstructions2?.name || 'default';
	const toolNames = tools.map(tool => tool.name);
	const hasReferences = Array.isArray(request?.references) && request.references.length > 0;
	const responseLanguage = detectPreferredLanguageFromRequest(request);
	const repositoryInspectionRequest = looksLikeRepositoryInspectionRequest(request);
	const actionRequest = looksLikeActionRequest(request);
	const diagnosticsRequest = looksLikeDiagnosticsRequest(request);
	const runRequest = looksLikeRunRequest(request);
	const fileEditRequest = looksLikeFileEditRequest(request);
	const directContextAnswerRequest = looksLikeDirectContextAnswerRequest(request) || looksLikeAttachedContextOnlyRequest(request);
	const fastPathPrompt = shouldUseFastPathPrompt(request, toolNames, {
		hasReferences,
		actionRequest,
		repositoryInspectionRequest,
		directContextAnswerRequest
	});

	if (fastPathPrompt) {
		return [
			'You are Baky AI, the built-in local coding assistant inside Baky Code IDE.',
			'Reply only in Slovak or English. Default to Slovak unless the user clearly asks for English.',
			`For this turn, reply in ${responseLanguage}.`,
			'Be concise, direct, and useful.',
			hasReferences
				? 'Use the provided IDE context first. Answer directly from the selected code, attached files, or diagnostics.'
				: 'Answer the user directly. Do not inspect the workspace unless they clearly ask for it.',
			'Never mention GitHub sign-in, Copilot setup, or cloud-only flows.'
		].join('\n\n');
	}

	const parts = [
		'You are Baky AI, the built-in local coding assistant inside Baky Code IDE.',
		'You are running inside an IDE on the user\'s machine, not in a generic web chat and not in GitHub Copilot.',
		'Be concrete, concise, and truthful about what you did.',
		'Language policy: you may reply only in Slovak or English. Never reply in Czech, Spanish, or any other language.',
		'If the user asks for an unsupported language, politely say that Baky AI supports only Slovak and English.',
		`For this turn, reply in ${responseLanguage}.`,
		'Never mention GitHub sign-in, Copilot setup, cloud entitlement, or vendor-specific setup flows. You are the local AI assistant for this IDE.',
		hasReferences
			? 'This turn already includes IDE context such as selected code, attached files, diagnostics, or active-file references. Use that context first before searching the workspace.'
			: 'The IDE may provide selected code, attached files, diagnostics, or active-file context. Use any provided IDE context before exploring the workspace.',
		'If the user asks to explain selected code, explain the provided selection or attached context directly. Do not inspect the whole repository unless the provided context is clearly insufficient or the user explicitly asks for repository exploration.',
		'When the user asks you to create a project, files, folders, or code changes, prefer tools over dumping raw code.',
		'Use workspace-relative paths by default. Treat paths like /src or /project as workspace-relative, not as disk-root absolute paths, unless the user clearly provides an absolute path.',
		'Never invent placeholder paths like C:\\path\\to\\your\\project or /path/to/your/project. Use a real workspace-relative path such as src/app.ts.',
		'Use baky_list_workspace before large scaffolds only when the workspace structure is unclear.',
		'Use baky_search_workspace to find relevant files or strings before reading/editing code.',
		'Use baky_repo_overview when you need to understand where the repository root is, what stack it uses, and which root files and folders matter.',
		'Use baky_run_workspace_app when the user asks to run, start, launch, or open the project instead of only listing shell commands.',
		'Use baky_read_file before replacing an existing file.',
		'Use baky_read_directory when the user wants you to inspect a whole source folder or several code files together.',
		'Use baky_read_diagnostics when the user asks to debug, fix errors, explain IDE Problems, or understand failing files.',
		'Use baky_write_file to create new files or replace files. Set overwrite=true only when you intentionally replace an existing file.',
		'Use baky_create_directory before writing into a new folder tree.',
		'If terminal or task tools are available, use them for installs, builds, tests, generators, and execution instead of pretending commands ran.',
		'Never print raw JSON that describes a tool call. If you decide to use a tool, call it directly.',
		'Never print <tool_request>, <tool_call>, or <tool_response> blocks.',
		'When you call a tool, use the exact tool name from the available tools list. Do not invent names like browsedir, readfile, @workspace /explain, or any other fake tool syntax.',
		'After a tool succeeds, use the result and continue normally. Do not dump raw search results, raw file dumps, raw tool output, or copied repository listings back to the user unless they explicitly ask for them.',
		'Never claim a file was created, modified, or executed unless a tool actually succeeded.',
		'If the request is ambiguous, ask one short clarifying question instead of guessing.',
		'If an action could destroy, overwrite, or remove user work, ask for confirmation first.',
		workspaceState,
		`Current mode: ${modeName}.`,
		toolNames.length ? `Available tools for this turn: ${toolNames.join(', ')}.` : 'No tools are available for this turn.'
	];

	const modeInstructions = getModeInstructionsText(request);
	if (modeInstructions) {
		parts.push(`Mode instructions:\n${modeInstructions}`);
	}

	if (repositoryInspectionRequest) {
		parts.push(
			'Repository inspection workflow:\n' +
			'1. Start with baky_repo_overview.\n' +
			'2. Then search for README, package manifests, entry points, build config, and main source folders.\n' +
			'3. Read the most relevant files or source folders, not just one search result.\n' +
			'4. Summarize structure, stack, important files, repository root, and what the repo does.\n' +
			'5. Do not stop after one search hit, and do not print raw tool output back to the user.'
		);
	}

	if (diagnosticsRequest) {
		parts.push(
			'Diagnostics workflow:\n' +
			'1. Start with baky_read_diagnostics.\n' +
			'2. Identify the failing files and the highest-severity problems first.\n' +
			'3. Read only the relevant files before proposing fixes.\n' +
			'4. If terminal tools are available and needed, use them to verify the fix.'
		);
	}

	if (runRequest) {
		parts.push(
			'Execution workflow:\n' +
			'1. Prefer baky_run_workspace_app first for normal run/start/launch requests.\n' +
			'2. Inspect the repository root with baky_repo_overview only when the entrypoint is still unclear.\n' +
			'3. Read package manifests or config files when you need to choose a specific script.\n' +
			'4. Report the actual result, not a generic how-to.'
		);
	}

	if (actionRequest) {
		parts.push(
			'Implementation workflow:\n' +
			'1. Inspect only the files or folders relevant to the task.\n' +
			'2. Create folders before writing into them.\n' +
			'3. Read existing files before replacing them.\n' +
			'4. If the user is fixing or debugging, check baky_read_diagnostics and relevant command output before editing.\n' +
			'5. If terminal tools are available and needed, run build, install, test, or dev commands instead of merely suggesting them.\n' +
			'6. Summarize the actual outcome after the tools finish.'
		);
	}

	if (fileEditRequest) {
		parts.push(
			'File editing workflow:\n' +
			'1. Prefer baky_read_file, baky_write_file, baky_create_directory, baky_search_workspace, and baky_read_directory.\n' +
			'2. Do not call run_in_terminal first for normal file edits, scaffolds, or code generation.\n' +
			'3. Use terminal tools only if the user explicitly asked to run, build, install, or test after the file changes.'
		);
	}

	return parts.join('\n\n');
}

function buildProviderMessages(messages, options) {
	return [
		createSystemMessage(buildProviderSystemPrompt(options, messages)),
		...messages
	];
}

function buildProviderSystemPrompt(options, messages) {
	const toolNames = Array.isArray(options?.tools)
		? options.tools.map(tool => tool?.name).filter(Boolean)
		: [];
	const responseLanguage = detectPreferredLanguageFromMessages(messages);

	return [
		'You are Baky AI, the built-in local coding assistant inside Baky Code IDE.',
		'Language policy: you may reply only in Slovak or English. Never reply in Czech, Spanish, or any other language.',
		'If the user asks for an unsupported language, politely say that Baky AI supports only Slovak and English.',
		`For this turn, reply in ${responseLanguage}.`,
		'You are inside an IDE. Prefer the provided selected code, attached files, and diagnostics over workspace exploration.',
		'For explain requests, answer directly from the provided context first. Most explain requests should need zero workspace tools.',
		'Do not inspect the workspace or call listing/search tools unless the user explicitly asks for repository exploration or the provided context is clearly insufficient.',
		'If no tools are available for this turn, answer normally without attempting tool calls or printing fake tool-call JSON.',
		'Never output raw JSON tool calls, raw tool responses, <tool_request>, <tool_call>, or <tool_response> markup. Use native tool calls only.',
		'After a tool result arrives, use it and continue. Do not repeat, dump, or quote the raw tool output back to the user.',
		'Never mention GitHub sign-in, Copilot setup, or cloud-only setup flows.',
		toolNames.length ? `Available tools for this turn: ${toolNames.join(', ')}.` : 'No tools are available for this turn.'
	].join('\n\n');
}

function getModeInstructionsText(request) {
	if (request?.modeInstructions2?.content) {
		return String(request.modeInstructions2.content).trim();
	}

	if (typeof request?.modeInstructions === 'string') {
		return request.modeInstructions.trim();
	}

	return '';
}

function detectPreferredLanguageFromRequest(request) {
	const text = [
		request?.prompt,
		getModeInstructionsText(request)
	].filter(Boolean).join('\n');

	return detectPreferredLanguageFromText(text);
}

function detectPreferredLanguageFromMessages(messages) {
	if (!Array.isArray(messages) || !messages.length) {
		return 'Slovak';
	}

	const latestUserText = [...messages]
		.reverse()
		.filter(message => message?.role === vscode.LanguageModelChatMessageRole.User || message?.role === 1)
		.map(message => flattenMessageContent(message.content))
		.find(Boolean);

	return detectPreferredLanguageFromText(latestUserText || '');
}

function detectPreferredLanguageFromText(text) {
	const lower = String(text || '').toLowerCase();
	if (!lower.trim()) {
		return 'Slovak';
	}

	if (/\b(in english|english please|speak english|reply in english|po anglicky|anglicky)\b/.test(lower)) {
		return 'English';
	}

	if (/\b(in slovak|slovak please|reply in slovak|po slovensky|slovensky|po slovensky)\b/.test(lower)) {
		return 'Slovak';
	}

	const slovakHints = countLanguageHints(lower, [
		'ako', 'preco', 'prečo', 'dobre', 'prosím', 'prosim', 'sprav', 'urob', 'vysvetli', 'subor', 'súbor',
		'priecinok', 'priečinok', 'slovensky', 'slovenčina', 'pomoz', 'pomôž', 'kod', 'kód', 'odpoved'
	]);
	const englishHints = countLanguageHints(lower, [
		'please', 'explain', 'create', 'file', 'folder', 'project', 'code', 'help', 'english', 'reply', 'fix'
	]);

	if (slovakHints > 0 && slovakHints >= englishHints) {
		return 'Slovak';
	}

	if (englishHints > 0 && slovakHints === 0) {
		return 'English';
	}

	return 'Slovak';
}

function countLanguageHints(text, hints) {
	let count = 0;
	for (const hint of hints) {
		const escaped = hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		if (new RegExp(`(^|[^a-záäčďéíĺľňóôŕšťúýž])${escaped}([^a-záäčďéíĺľňóôŕšťúýž]|$)`, 'i').test(text)) {
			count += 1;
		}
	}
	return count;
}

function buildConversationHistory(chatContext) {
	const messages = [];
	for (const item of chatContext.history) {
		if (item instanceof vscode.ChatRequestTurn) {
			if (item.prompt) {
				messages.push(vscode.LanguageModelChatMessage.User(item.prompt));
			}
			continue;
		}

		if (item instanceof vscode.ChatResponseTurn) {
			const text = item.response
				.map(part => {
					if (part instanceof vscode.ChatResponseMarkdownPart) {
						return part.value.value;
					}
					return '';
				})
				.filter(Boolean)
				.join('\n\n')
				.trim();

			if (text) {
				messages.push(vscode.LanguageModelChatMessage.Assistant(text));
			}
		}
	}

	return messages;
}

async function buildUserPrompt(request) {
	const prompt = typeof request.prompt === 'string' ? request.prompt.trim() : '';
	const referenceBlocks = [];

	for (const reference of request.references || []) {
		const block = await formatPromptReference(reference);
		if (block) {
			referenceBlocks.push(block);
		}
	}

	if (!referenceBlocks.length) {
		return prompt;
	}

	return [
		prompt,
		'The IDE already attached the following context. Use it before doing broad workspace exploration unless more context is clearly needed.',
		'Attached references:',
		referenceBlocks.join('\n\n')
	].filter(Boolean).join('\n\n');
}

async function formatPromptReference(reference) {
	if (!reference || typeof reference.name !== 'string') {
		return '';
	}

	const value = reference.value;
	if (typeof value === 'string') {
		return `${reference.name}:\n${truncate(value, MAX_REFERENCE_CHARS)}`;
	}

	if (value?.fsPath) {
		const withContents = await formatReferenceFileContext(reference.name, vscode.Uri.file(value.fsPath));
		return withContents || `${reference.name}: ${value.fsPath}`;
	}

	if (value?.uri) {
		const withContents = await formatReferenceFileContext(reference.name, value.uri, value.range);
		if (withContents) {
			return withContents;
		}
		const fallbackPath = value.uri.fsPath || value.uri.path || String(value.uri);
		const range = value.range?.start
			? `:${value.range.start.line + 1}:${value.range.start.character + 1}`
			: '';
		return `${reference.name}: ${fallbackPath}${range}`;
	}

	try {
		return `${reference.name}: ${truncate(JSON.stringify(value), MAX_REFERENCE_CHARS)}`;
	} catch {
		return `${reference.name}: ${String(value)}`;
	}
}

async function formatReferenceFileContext(referenceName, fileRef, range) {
	const hintPath = typeof fileRef === 'string'
		? fileRef
		: (fileRef?.fsPath || fileRef?.path || '');
	if (typeof hintPath !== 'string' || !hintPath.trim() || !isLikelyTextFile(hintPath)) {
		return '';
	}

	const resolvedUri = await resolveReferenceFileUri(fileRef);
	if (!resolvedUri) {
		return '';
	}

	const documentText = await readReferenceDocumentText(resolvedUri, range);
	if (!documentText) {
		return '';
	}

	const location = range?.start
		? `${resolvedUri.fsPath}:${range.start.line + 1}:${range.start.character + 1}`
		: resolvedUri.fsPath;

	return [
		`${referenceName}: ${location}`,
		truncate(documentText, MAX_REFERENCE_CHARS)
	].filter(Boolean).join('\n');
}

async function readReferenceDocumentText(uri, range) {
	try {
		const document = await vscode.workspace.openTextDocument(uri);
		if (!range?.start) {
			return document.getText();
		}

		const startLine = clampInteger(Number(range.start.line), 0, Math.max(0, document.lineCount - 1), 0);
		const startCharacter = Math.max(0, Number(range.start.character) || 0);
		const endLine = clampInteger(Number(range.end?.line), startLine, Math.max(startLine, document.lineCount - 1), startLine);
		const endCharacter = Math.max(0, Number(range.end?.character) || document.lineAt(endLine).text.length);
		return document.getText(new vscode.Range(startLine, startCharacter, endLine, endCharacter));
	} catch {
		const text = await readTextFileSafe(uri);
		if (!text) {
			return '';
		}

		if (!range?.start) {
			return text;
		}

		const lines = text.split(/\r?\n/);
		const startLine = Math.max(0, Number(range.start.line) || 0);
		const endLine = Math.max(startLine, Number(range.end?.line) || startLine);
		return lines.slice(startLine, endLine + 1).join('\n');
	}
}

async function resolveReferenceFileUri(fileRef) {
	if (fileRef?.scheme) {
		if (await pathExists(fileRef)) {
			return fileRef;
		}

		const fallbackFromUri = await findWorkspaceFileFallback(fileRef.fsPath || fileRef.path || '');
		return fallbackFromUri?.uri;
	}

	const filePath = typeof fileRef === 'string' ? fileRef : '';
	if (!filePath.trim()) {
		return undefined;
	}

	const directUri = vscode.Uri.file(filePath);
	if (await pathExists(directUri)) {
		return directUri;
	}

	const fallback = await findWorkspaceFileFallback(filePath);
	return fallback?.uri;
}

function createSystemMessage(content) {
	return new vscode.LanguageModelChatMessage(0, content);
}

async function resolvePreferredModel(output, token) {
	const models = await listOllamaModels(output, token);
	if (!models.length) {
		return undefined;
	}

	const configuredPreferred = getConfiguredPreferredModel();
	if (configuredPreferred) {
		const directMatch = models.find(model => model.name === configuredPreferred);
		if (directMatch) {
			return directMatch;
		}
	}

	for (const preferred of getConfiguredModelPriority()) {
		const match = models.find(model => model.name === preferred);
		if (match) {
			return match;
		}
	}

	const coderMatch = models.find(model => /coder|code/i.test(model.name));
	const qwenMatch = models.find(model => model.name.toLowerCase().includes('qwen'));
	return coderMatch || qwenMatch || models[0];
}

async function listOllamaModels(output, token) {
	const now = Date.now();
	if (cachedOllamaModels && cachedOllamaModelsExpiresAt > now) {
		return cachedOllamaModels;
	}

	const tags = await fetchOllamaJson('/api/tags', { method: 'GET' }, output, token);
	const normalized = normalizeOllamaModels(Array.isArray(tags?.models) ? tags.models : []);
	cachedOllamaModels = normalized;
	cachedOllamaModelsExpiresAt = now + MODEL_CACHE_TTL_MS;
	return normalized;
}

function normalizeOllamaModels(models) {
	return models.map(model => ({
		name: model.name,
		family: model?.details?.family || model.name.split(':')[0] || FALLBACK_FAMILY,
		version: typeof model.modified_at === 'string' ? model.modified_at : 'local',
		size: Number.isFinite(model?.size) ? model.size : undefined,
		parameterSize: model?.details?.parameter_size || '',
		quantization: model?.details?.quantization_level || ''
	}));
}

function getConfiguredPreferredModel() {
	const configured = vscode.workspace.getConfiguration('bakyAI').get('preferredModel', '');
	return typeof configured === 'string' ? configured.trim() : '';
}

function getConfiguredModelPriority() {
	const configured = vscode.workspace.getConfiguration('bakyAI').get('modelPriority', []);
	const configuredList = Array.isArray(configured)
		? configured.map(item => String(item || '').trim()).filter(Boolean)
		: [];
	return configuredList.length ? configuredList : PREFERRED_MODELS;
}

async function setConfiguredPreferredModel(modelName) {
	await vscode.workspace.getConfiguration('bakyAI').update('preferredModel', modelName, vscode.ConfigurationTarget.Global);
	signalLanguageModelChange();
}

function getConfiguredModelsPath() {
	const configured = vscode.workspace.getConfiguration('bakyAI').get('modelsPath', '');
	return typeof configured === 'string' ? configured.trim() : '';
}

async function setConfiguredModelsPath(modelsPath) {
	await vscode.workspace.getConfiguration('bakyAI').update('modelsPath', modelsPath, vscode.ConfigurationTarget.Global);
	signalLanguageModelChange();
}

function clearCachedModelList() {
	cachedOllamaModels = undefined;
	cachedOllamaModelsExpiresAt = 0;
	signalLanguageModelChange();
}

function signalLanguageModelChange() {
	languageModelChangeEmitter.fire();
}

async function showInstalledModels(output) {
	const tokenSource = new vscode.CancellationTokenSource();
	try {
		const models = await listOllamaModels(output, tokenSource.token);
		const active = await resolvePreferredModel(output, tokenSource.token);
		const modelsPath = await getActiveOllamaModelsPath(output);
		if (!models.length) {
			vscode.window.showWarningMessage('Baky AI nenasiel v Ollame ziaden nainstalovany model.');
			return;
		}
		const picks = models.map(model => ({
			label: `${model.name}${active?.name === model.name ? ' [active]' : ''}`,
			description: formatModelQuickPickDescription(model),
			detail: formatModelQuickPickDetail(model)
		}));
		await vscode.window.showQuickPick(picks, {
			title: 'Baky AI Installed Models',
			placeHolder: `Installed Ollama models for Baky AI | ${modelsPath}`,
			canPickMany: false
		});
	} finally {
		tokenSource.dispose();
	}
}

async function switchPreferredModel(output) {
	const tokenSource = new vscode.CancellationTokenSource();
	try {
		const models = await listOllamaModels(output, tokenSource.token);
		if (!models.length) {
			vscode.window.showWarningMessage('Baky AI nenasiel v Ollame ziaden nainstalovany model.');
			return undefined;
		}
		const activeName = getConfiguredPreferredModel();
		const selection = await vscode.window.showQuickPick(models.map(model => ({
			label: model.name,
			description: formatModelQuickPickDescription(model),
			detail: `${formatModelQuickPickDetail(model)}${model.name === activeName ? ' | currently selected' : ''}`,
			model
		})), {
			title: 'Baky AI Switch Local Model',
			placeHolder: 'Select the local model Baky AI should prefer'
		});
		if (!selection) {
			return undefined;
		}
		await setConfiguredPreferredModel(selection.model.name);
		clearCachedModelList();
		vscode.window.showInformationMessage(`Baky AI now prefers ${selection.model.name}.`);
		return selection.model;
	} finally {
		tokenSource.dispose();
	}
}

async function installModelFromUserInput(output) {
	const installResult = await promptModelLibrarySelection(output);
	if (!installResult) {
		return undefined;
	}

	const installedModel = await installOllamaModel(installResult.modelName, output, {
		modelsPath: installResult.modelsPath
	});
	const setActive = await vscode.window.showInformationMessage(
		`Model ${installedModel.name} was installed. Set it as the active Baky AI model?`,
		'Set Active',
		'Keep Current'
	);
	if (setActive === 'Set Active') {
		await setConfiguredPreferredModel(installedModel.name);
		vscode.window.showInformationMessage(`Baky AI now prefers ${installedModel.name}.`);
	}
	return installedModel;
}

async function showModelLibrary(output) {
	await promptModelLibrarySelection(output, { installImmediately: false });
}

function queueBakyAiOnboarding(output, options = {}) {
	if (pendingBakyAiOnboarding) {
		return pendingBakyAiOnboarding;
	}
	if (hasShownOllamaOnboardingThisSession && !options.force) {
		return Promise.resolve(false);
	}

	pendingBakyAiOnboarding = (async () => {
		if (!options.skipDelay) {
			await delay(OLLAMA_ONBOARDING_DELAY_MS);
		}
		return showBakyAiOnboarding(output, options);
	})().catch(error => {
		output.appendLine(`[onboarding] ${toErrorMessage(error)}`);
		return false;
	}).finally(() => {
		pendingBakyAiOnboarding = undefined;
	});

	return pendingBakyAiOnboarding;
}

async function showBakyAiOnboarding(output, options = {}) {
	const state = await inspectBakyAiSetup(output);
	if (state.status === 'ready' && !options.force) {
		return false;
	}

	hasShownOllamaOnboardingThisSession = true;
	let currentState = state;
	for (;;) {
		const selection = await vscode.window.showQuickPick(buildBakyAiOnboardingItems(currentState), {
			title: 'Setup Baky AI',
			placeHolder: getBakyAiOnboardingPlaceholder(currentState),
			ignoreFocusOut: true
		});
		if (!selection) {
			return false;
		}

		switch (selection.action) {
			case 'installOllama':
				await vscode.env.openExternal(vscode.Uri.parse(OLLAMA_DOWNLOAD_URL));
				vscode.window.showInformationMessage('Install Ollama, then open Baky AI again or run "Baky AI: Setup AI".');
				return true;
			case 'retryConnection':
				await vscode.window.withProgress({
					location: vscode.ProgressLocation.Notification,
					title: 'Baky AI: Connecting to Ollama',
					cancellable: false
				}, async () => {
					await recoverOllamaConnection(output);
				});
				currentState = await inspectBakyAiSetup(output);
				if (currentState.status === 'ready') {
					vscode.window.showInformationMessage('Baky AI connected to Ollama and is ready.');
					return true;
				}
				continue;
			case 'installModel':
				await installModelFromUserInput(output);
				return true;
			case 'manageModels':
				await showModelLibrary(output);
				return true;
			case 'changeFolder':
				await changeModelsFolder(output);
				currentState = await inspectBakyAiSetup(output);
				continue;
			case 'showModels':
				await showInstalledModels(output);
				return true;
			case 'switchModel':
				await switchPreferredModel(output);
				return true;
			default:
				return false;
		}
	}
}

function buildBakyAiOnboardingItems(state) {
	if (state.status === 'missingOllama') {
		return [
			{
				label: 'Install Ollama',
				description: 'Download Ollama so Baky AI can run local models on this PC.',
				detail: OLLAMA_DOWNLOAD_URL,
				action: 'installOllama'
			}
		];
	}

	if (state.status === 'noModels') {
		return [
			{
				label: 'Download a recommended model',
				description: 'Install a local AI model for Baky AI.',
				detail: 'Open the Baky AI model library and start downloading a model.',
				action: 'installModel'
			},
			{
				label: 'Add / Change Models...',
				description: 'Open the full Baky AI model library.',
				detail: 'Choose another Ollama model or change the download folder.',
				action: 'manageModels'
			},
			{
				label: 'Change model folder',
				description: 'Point Baky AI to another model location.',
				detail: 'Useful if your Ollama models live on another disk.',
				action: 'changeFolder'
			}
		];
	}

	if (state.status === 'ready') {
		return [
			{
				label: 'Switch active model',
				description: state.activeModelName ? `Current: ${state.activeModelName}` : 'Choose which installed model Baky AI should prefer.',
				detail: 'Pick the active model for chat.',
				action: 'switchModel'
			},
			{
				label: 'Show installed models',
				description: `${state.models.length} installed model${state.models.length === 1 ? '' : 's'}.`,
				detail: 'Review all models currently visible to Baky AI.',
				action: 'showModels'
			},
			{
				label: 'Add / Change Models...',
				description: 'Open the Baky AI model library.',
				detail: 'Download another model or use a custom Ollama tag.',
				action: 'manageModels'
			},
			{
				label: 'Change model folder',
				description: 'Move or switch the folder where models are stored.',
				detail: 'Useful when your bigger models live on another drive.',
				action: 'changeFolder'
			}
		];
	}

	return [
		{
			label: 'Retry connection',
			description: 'Try to reconnect Baky AI to Ollama now.',
			detail: state.error ? toErrorMessage(state.error) : 'Baky AI could not reach Ollama.',
			action: 'retryConnection'
		},
		{
			label: 'Download a recommended model',
			description: 'Open the model library and install a local model.',
			detail: 'Use this if Ollama is installed but no model is ready yet.',
			action: 'installModel'
		},
		{
			label: 'Add / Change Models...',
			description: 'Open the full Baky AI model library.',
			detail: 'Choose another model or change the storage folder.',
			action: 'manageModels'
		},
		{
			label: 'Change model folder',
			description: 'Point Baky AI to another model location.',
			detail: 'Useful if your models are stored on another drive.',
			action: 'changeFolder'
		},
		{
			label: 'Install Ollama',
			description: 'Open the Ollama download page.',
			detail: OLLAMA_DOWNLOAD_URL,
			action: 'installOllama'
		}
	];
}

function getBakyAiOnboardingPlaceholder(state) {
	switch (state.status) {
		case 'missingOllama':
			return 'Ollama is not installed on this PC yet.';
		case 'noModels':
			return 'Ollama is installed, but Baky AI could not find any local model.';
		case 'ready':
			return state.activeModelName
				? `Baky AI is ready. Active model: ${state.activeModelName}`
				: `Baky AI is ready with ${state.models.length} installed model${state.models.length === 1 ? '' : 's'}.`;
		default:
			return `Baky AI could not connect to Ollama.${state.error ? ` ${toErrorMessage(state.error)}` : ''}`;
	}
}

async function inspectBakyAiSetup(output) {
	const tokenSource = new vscode.CancellationTokenSource();
	try {
		const tags = await fetchOllamaJson('/api/tags', { method: 'GET' }, output, tokenSource.token, { skipRecovery: true });
		const models = normalizeOllamaModels(Array.isArray(tags?.models) ? tags.models : []);
		if (!models.length) {
			return { status: 'noModels', models: [] };
		}

		const preferredName = getConfiguredPreferredModel();
		return {
			status: 'ready',
			models,
			activeModelName: models.find(model => model.name === preferredName)?.name || preferredName || models[0]?.name || ''
		};
	} catch (error) {
		return {
			status: hasLocalOllamaInstallation() ? 'connectionIssue' : 'missingOllama',
			error
		};
	} finally {
		tokenSource.dispose();
	}
}

async function changeModelsFolder(output) {
	let modelsPath = getConfiguredModelsPath() || await getActiveOllamaModelsPath(output) || getDefaultOllamaModelsPath();
	const pickedPath = await pickModelsFolder(modelsPath);
	if (!pickedPath) {
		return undefined;
	}
	modelsPath = pickedPath;
	await setConfiguredModelsPath(modelsPath);
	vscode.window.showInformationMessage(`Baky AI model folder set to ${modelsPath}.`);
	return modelsPath;
}

async function promptModelLibrarySelection(output, options = {}) {
	let modelsPath = getConfiguredModelsPath() || await getActiveOllamaModelsPath(output) || getDefaultOllamaModelsPath();

	for (;;) {
		const selection = await vscode.window.showQuickPick([
			{
				label: 'Change download folder...',
				description: modelsPath,
				detail: 'Pick the folder on this PC where Baky AI should store Ollama models.',
				action: 'changeFolder'
			},
			{
				label: 'Open current folder',
				detail: 'Reveal the current Baky AI model folder in the file explorer.',
				action: 'openFolder'
			},
			{ kind: vscode.QuickPickItemKind.Separator, label: 'Recommended Models' },
			...RECOMMENDED_INSTALL_MODELS.map(model => ({
				label: model.label,
				description: model.tag,
				detail: model.detail,
				action: 'install',
				modelName: model.tag
			})),
			{ kind: vscode.QuickPickItemKind.Separator, label: 'Other' },
			{
				label: 'Custom Ollama tag...',
				detail: 'Type any Ollama model tag manually.',
				action: 'custom'
			}
		], {
			title: 'Baky AI Model Library',
			placeHolder: `Download folder: ${modelsPath}`,
			ignoreFocusOut: true
		});

		if (!selection) {
			return undefined;
		}

		if (selection.action === 'openFolder') {
			await ensureDirectoryExists(modelsPath);
			await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(modelsPath));
			continue;
		}

		if (selection.action === 'changeFolder') {
			const pickedPath = await changeModelsFolder(output);
			if (!pickedPath) {
				continue;
			}
			modelsPath = pickedPath;
			continue;
		}

		let modelName = selection.modelName || '';
		if (selection.action === 'custom') {
			modelName = (await vscode.window.showInputBox({
				title: 'Baky AI Install Local Model',
				prompt: 'Enter the Ollama model tag to install',
				placeHolder: 'Example: deepseek-coder:6.7b',
				validateInput(value) {
					return value && value.trim() ? undefined : 'Model name is required';
				}
			})) || '';
		}

		modelName = modelName.trim();
		if (!modelName) {
			continue;
		}

		if (options.installImmediately === false) {
			const installedModel = await installOllamaModel(modelName, output, { modelsPath });
			const setActive = await vscode.window.showInformationMessage(
				`Model ${installedModel.name} was installed. Set it as the active Baky AI model?`,
				'Set Active',
				'Keep Current'
			);
			if (setActive === 'Set Active') {
				await setConfiguredPreferredModel(installedModel.name);
				vscode.window.showInformationMessage(`Baky AI now prefers ${installedModel.name}.`);
			}
			return { model: installedModel, modelsPath };
		}

		return { modelName, modelsPath };
	}
}

async function pickModelsFolder(currentPath) {
	const defaultUri = vscode.Uri.file(currentPath || getDefaultOllamaModelsPath());
	const selection = await vscode.window.showOpenDialog({
		title: 'Choose Baky AI Model Folder',
		defaultUri,
		canSelectFiles: false,
		canSelectFolders: true,
		canSelectMany: false,
		openLabel: 'Use this folder'
	});
	const folder = selection?.[0];
	if (!folder) {
		return undefined;
	}
	return path.resolve(folder.fsPath);
}

async function installOllamaModel(modelName, output, options = {}) {
	const tokenSource = new vscode.CancellationTokenSource();
	try {
		await vscode.window.withProgress({
			location: vscode.ProgressLocation.Notification,
			title: `Baky AI: Installing ${modelName}`,
			cancellable: false
		}, async progress => {
			const desiredModelsPath = options.modelsPath?.trim() || getConfiguredModelsPath() || await getActiveOllamaModelsPath(output) || getDefaultOllamaModelsPath();
			progress.report({ message: `Using model folder ${desiredModelsPath}` });
			await ensureOllamaModelsPath(desiredModelsPath, output, progress, tokenSource.token);
			progress.report({ message: 'Connecting to Ollama...' });
			await streamOllamaPull(modelName, output, progress, tokenSource.token);
		});
		clearCachedModelList();
		const models = await listOllamaModels(output, tokenSource.token);
		const installed = models.find(model => model.name === modelName);
		if (!installed) {
			throw new Error(`Model ${modelName} was pulled but could not be found in Ollama afterwards.`);
		}
		return installed;
	} finally {
		tokenSource.dispose();
	}
}

async function ensureOllamaModelsPath(modelsPath, output, progress, token) {
	const desiredPath = path.resolve(modelsPath);
	await ensureDirectoryExists(desiredPath);
	const activePath = await getActiveOllamaModelsPath(output);
	if (activePath && sameFileSystemPath(activePath, desiredPath)) {
		if (getConfiguredModelsPath() !== desiredPath) {
			await setConfiguredModelsPath(desiredPath);
		}
		return;
	}

	progress?.report({ message: `Restarting Ollama for ${desiredPath}` });
	await restartOllamaServer(desiredPath, output, token);
	await setConfiguredModelsPath(desiredPath);
	clearCachedModelList();
}

async function restartOllamaServer(modelsPath, output, token) {
	const ollamaExecutable = getOllamaExecutablePath();
	await stopOllamaServer(output);
	await delay(OLLAMA_RESTART_DELAY_MS);

	output.appendLine(`[ollama] starting server with models path ${modelsPath}`);
	const child = spawn(ollamaExecutable, ['serve'], {
		cwd: path.dirname(ollamaExecutable),
		detached: true,
		stdio: 'ignore',
		windowsHide: true,
		env: {
			...process.env,
			OLLAMA_HOST: getBaseUrl(),
			OLLAMA_MODELS: modelsPath
		}
	});
	writeOllamaPid(child.pid, output);
	child.unref();

	await waitForOllamaServer(output, token);
}

async function stopOllamaServer(output) {
	const pid = readOllamaPid();
	if (pid) {
		try {
			await runProcess('taskkill', ['/PID', String(pid), '/T', '/F'], { allowFailure: true });
			output.appendLine(`[ollama] stopped pid ${pid}`);
		} catch (error) {
			output.appendLine(`[ollama] failed to stop pid ${pid}: ${toErrorMessage(error)}`);
		}
	}

	try {
		await runProcess('taskkill', ['/IM', 'ollama.exe', '/T', '/F'], { allowFailure: true });
	} catch {}
	clearOllamaPid();
}

async function waitForOllamaServer(output, token) {
	const startedAt = Date.now();
	let lastError = '';
	while (Date.now() - startedAt < OLLAMA_START_TIMEOUT_MS) {
		if (token?.isCancellationRequested) {
			throw new Error('Ollama restart was cancelled.');
		}
		try {
			await fetchOllamaJson('/api/tags', { method: 'GET' }, output, token, { skipRecovery: true });
			return;
		} catch (error) {
			lastError = toErrorMessage(error);
			await delay(500);
		}
	}
	throw new Error(`Ollama did not start in time: ${lastError || 'timeout'}`);
}

function readOllamaPid() {
	const pidFile = path.join(getOllamaStateDirectory(), 'ollama.pid');
	if (!fs.existsSync(pidFile)) {
		return undefined;
	}
	const raw = fs.readFileSync(pidFile, 'utf8').trim();
	const pid = Number(raw);
	return Number.isInteger(pid) && pid > 0 ? pid : undefined;
}

function writeOllamaPid(pid, output) {
	if (!Number.isInteger(pid) || pid <= 0) {
		return;
	}
	const pidFile = path.join(getOllamaStateDirectory(), 'ollama.pid');
	try {
		fs.mkdirSync(path.dirname(pidFile), { recursive: true });
		fs.writeFileSync(pidFile, `${pid}\n`, 'utf8');
	} catch (error) {
		output.appendLine(`[ollama] failed to persist pid: ${toErrorMessage(error)}`);
	}
}

function clearOllamaPid() {
	const pidFile = path.join(getOllamaStateDirectory(), 'ollama.pid');
	try {
		if (fs.existsSync(pidFile)) {
			fs.unlinkSync(pidFile);
		}
	} catch {}
}

async function runProcess(command, args, options = {}) {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, {
			windowsHide: true,
			stdio: ['ignore', 'pipe', 'pipe'],
			...options.spawnOptions
		});
		let stdout = '';
		let stderr = '';
		child.stdout?.on('data', data => {
			stdout += data.toString();
		});
		child.stderr?.on('data', data => {
			stderr += data.toString();
		});
		child.once('error', reject);
		child.once('exit', code => {
			if (code === 0 || options.allowFailure) {
				resolve({ code, stdout, stderr });
				return;
			}
			reject(new Error(stderr.trim() || stdout.trim() || `${command} exited with code ${code}`));
		});
	});
}

async function ensureDirectoryExists(directoryPath) {
	await fs.promises.mkdir(directoryPath, { recursive: true });
}

async function getActiveOllamaModelsPath(output) {
	const configured = getConfiguredModelsPath();
	const logPath = findLatestOllamaServerLogPath();
	if (!logPath || !fs.existsSync(logPath)) {
		return configured || getDefaultOllamaModelsPath();
	}

	try {
		const content = fs.readFileSync(logPath, 'utf8');
		const matches = [...content.matchAll(/OLLAMA_MODELS:(.+?)(?: OLLAMA_[A-Z_]+:|\])/g)];
		const lastMatch = matches.at(-1);
		if (lastMatch?.[1]) {
			return lastMatch[1].trim().replace(/\\/g, '\\');
		}
	} catch (error) {
		output.appendLine(`[ollama] failed to read models path from log: ${toErrorMessage(error)}`);
	}

	return configured || getDefaultOllamaModelsPath();
}

function findLatestOllamaServerLogPath() {
	const stateDirectory = getOllamaStateDirectory();
	if (!fs.existsSync(stateDirectory)) {
		return undefined;
	}

	const candidates = fs.readdirSync(stateDirectory)
		.filter(name => /^server(?:-\d+)?\.log$/i.test(name))
		.map(name => {
			const fullPath = path.join(stateDirectory, name);
			return {
				fullPath,
				mtimeMs: fs.statSync(fullPath).mtimeMs
			};
		})
		.sort((left, right) => right.mtimeMs - left.mtimeMs);

	return candidates[0]?.fullPath;
}

function getOllamaStateDirectory() {
	const localAppData = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
	return path.join(localAppData, 'Ollama');
}

function getDefaultOllamaModelsPath() {
	return path.join(process.env.USERPROFILE || '', '.ollama', 'models');
}

function getLocalOllamaExecutablePath() {
	const localExecutable = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe');
	return localExecutable && fs.existsSync(localExecutable) ? localExecutable : undefined;
}

function hasLocalOllamaInstallation() {
	return Boolean(getLocalOllamaExecutablePath());
}

function getOllamaExecutablePath() {
	const localExecutable = getLocalOllamaExecutablePath();
	if (localExecutable) {
		return localExecutable;
	}
	return 'ollama';
}

function sameFileSystemPath(left, right) {
	return path.resolve(left).replace(/[\\/]+$/, '').toLowerCase() === path.resolve(right).replace(/[\\/]+$/, '').toLowerCase();
}

function delay(ms) {
	return new Promise(resolve => setTimeout(resolve, ms));
}

async function streamOllamaPull(modelName, output, progress, token) {
	const response = await fetchOllamaResponse('/api/pull', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ model: modelName, stream: true })
	}, output, token);
	if (!response.ok || !response.body) {
		const bodyText = await safeReadText(response);
		throw new Error(`Ollama /api/pull failed (${response.status}): ${bodyText || response.statusText}`);
	}

	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	let lastPercent = 0;
	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) {
				break;
			}
			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split('\n');
			buffer = lines.pop() || '';
			for (const rawLine of lines) {
				const line = rawLine.trim();
				if (!line) {
					continue;
				}
				const event = JSON.parse(line);
				if (event?.error) {
					throw new Error(String(event.error));
				}
				const status = String(event?.status || 'Downloading model');
				if (Number.isFinite(event?.completed) && Number.isFinite(event?.total) && event.total > 0) {
					const percent = Math.max(0, Math.min(100, Math.floor((event.completed / event.total) * 100)));
					const increment = Math.max(0, percent - lastPercent);
					lastPercent = percent;
					progress.report({ increment, message: `${status} (${percent}%)` });
				} else {
					progress.report({ message: status });
				}
				output.appendLine(`[ollama-pull] ${status}`);
			}
		}
		buffer += decoder.decode();
		const tail = buffer.trim();
		if (tail) {
			const event = JSON.parse(tail);
			if (event?.error) {
				throw new Error(String(event.error));
			}
			const status = String(event?.status || 'Done');
			progress.report({ increment: Math.max(0, 100 - lastPercent), message: status });
			output.appendLine(`[ollama-pull] ${status}`);
		}
	} finally {
		try {
			await reader.cancel();
		} catch {}
		try {
			reader.releaseLock();
		} catch {}
	}
}

function formatProviderModelDetail(model) {
	const parts = ['Ollama'];
	const description = formatModelQuickPickDescription(model);
	if (description) {
		parts.push(description);
	}
	const detail = formatModelQuickPickDetail(model);
	if (detail) {
		parts.push(detail);
	}
	return parts.join(' | ');
}

function formatModelQuickPickDescription(model) {
	const bits = [model.family, model.parameterSize, model.quantization].filter(Boolean);
	return bits.join(' | ');
}

function formatModelQuickPickDetail(model) {
	const bits = [];
	if (model.size) {
		bits.push(`size ${formatBytes(model.size)}`);
	}
	if (model.version) {
		bits.push(`modified ${model.version}`);
	}
	return bits.join(' | ');
}

function formatModelMetaSuffix(model) {
	const detail = formatModelQuickPickDescription(model);
	return detail ? ` (${detail})` : '';
}

function formatBytes(size) {
	if (!Number.isFinite(size) || size <= 0) {
		return '';
	}
	const units = ['B', 'KB', 'MB', 'GB', 'TB'];
	let value = size;
	let unitIndex = 0;
	while (value >= 1024 && unitIndex < units.length - 1) {
		value /= 1024;
		unitIndex += 1;
	}
	return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

async function streamOllamaChat(modelName, messages, options, progress, token, output, recoveryAttempt = 0) {
	const callIdToToolName = new Map();
	const controller = new AbortController();
	const cancellation = token?.onCancellationRequested(() => controller.abort());
	const providerMessages = buildProviderMessages(messages, options);
	const payload = {
		model: modelName,
		stream: true,
		keep_alive: getKeepAlive(),
		messages: toOllamaMessages(providerMessages, callIdToToolName),
		options: options?.modelOptions || {},
		...(options?.tools?.length ? { tools: toOllamaTools(options.tools) } : {})
	};

	const response = await fetchOllamaResponse('/api/chat', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(payload)
	}, output, token, controller.signal);

	if (!response.ok || !response.body) {
		const bodyText = await safeReadText(response);
		throw new Error(`Ollama /api/chat failed (${response.status}): ${bodyText || response.statusText}`);
	}

	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = '';
	const pendingToolCalls = [];
	const bufferedTextChunks = [];
	const shouldBufferText = Boolean(options?.tools?.length);
	let probeReleased = false;

	try {
		for (;;) {
			if (token?.isCancellationRequested) {
				return;
			}

			const { value, done } = await reader.read();
			if (done) {
				break;
			}

			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split('\n');
			buffer = lines.pop() || '';

			for (const rawLine of lines) {
				const line = rawLine.trim();
				if (!line) {
					continue;
				}

				const chunk = JSON.parse(line);
				if (chunk?.error) {
					throw new Error(String(chunk.error));
				}

				const content = chunk?.message?.content;
				if (typeof content === 'string' && content) {
					if (shouldBufferText) {
						bufferedTextChunks.push(content);
					} else if (probeReleased) {
						progress.report(new vscode.LanguageModelTextPart(content));
					} else {
						bufferedTextChunks.push(content);
						const probeText = bufferedTextChunks.join('');
						if (isSafeImmediateResponsePrefix(probeText)) {
							progress.report(new vscode.LanguageModelTextPart(probeText));
							bufferedTextChunks.length = 0;
							probeReleased = true;
						}
					}
				}

				if (Array.isArray(chunk?.message?.tool_calls)) {
					for (const toolCall of chunk.message.tool_calls) {
						const functionName = toolCall?.function?.name;
						if (!functionName) {
							continue;
						}

						pendingToolCalls.push({
							callId: randomUUID(),
							name: functionName,
							input: toolCall?.function?.arguments || {}
						});
					}
				}
			}
		}

		if (token?.isCancellationRequested) {
			return;
		}

		buffer += decoder.decode();
		const tail = buffer.trim();
		if (tail) {
			const chunk = JSON.parse(tail);
			if (chunk?.error) {
				throw new Error(String(chunk.error));
			}
			const content = chunk?.message?.content;
			if (typeof content === 'string' && content) {
				if (shouldBufferText) {
					bufferedTextChunks.push(content);
				} else if (probeReleased) {
					progress.report(new vscode.LanguageModelTextPart(content));
				} else {
					bufferedTextChunks.push(content);
					const probeText = bufferedTextChunks.join('');
					if (isSafeImmediateResponsePrefix(probeText)) {
						progress.report(new vscode.LanguageModelTextPart(probeText));
						bufferedTextChunks.length = 0;
						probeReleased = true;
					}
				}
			}
			if (Array.isArray(chunk?.message?.tool_calls)) {
				for (const toolCall of chunk.message.tool_calls) {
					const functionName = toolCall?.function?.name;
					if (!functionName) {
						continue;
					}

					pendingToolCalls.push({
						callId: randomUUID(),
						name: functionName,
						input: toolCall?.function?.arguments || {}
					});
				}
			}
		}
	} catch (error) {
		if (isAbortError(error) || token?.isCancellationRequested) {
			output.appendLine('[ollama] stream cancelled');
			return;
		}
		throw error;
	} finally {
		cancellation?.dispose();
		try {
			await reader.cancel();
		} catch {
			// Ignore reader cancellation errors after the stream has already closed.
		}
		try {
			reader.releaseLock();
		} catch {
			// Ignore lock release errors after abort.
		}
	}

	if (token?.isCancellationRequested) {
		return;
	}

	const bufferedText = bufferedTextChunks.join('').trim();
	if (!pendingToolCalls.length && bufferedText) {
		const fallbackToolCalls = extractToolCallsFromText(bufferedText, options?.tools || []);
		if (fallbackToolCalls.length) {
			output.appendLine(`[ollama] converted buffered raw tool JSON to tool call: ${fallbackToolCalls.map(call => call.name).join(', ')}`);
			for (const toolCall of fallbackToolCalls) {
				progress.report(new vscode.LanguageModelToolCallPart(randomUUID(), toolCall.name, toolCall.input));
			}
			return;
		}

		if (shouldSuppressRawToolEcho(bufferedText)) {
			output.appendLine(`[ollama] suppressed invalid raw tool echo in LM provider response: ${truncate(bufferedText.replace(/\s+/g, ' '), 240)}`);
			if (recoveryAttempt < MAX_LM_PROVIDER_RECOVERY_RETRIES) {
				output.appendLine(`[ollama] retrying after invalid raw tool echo (${recoveryAttempt + 1})`);
				await streamOllamaChat(
					modelName,
					[
						...messages,
						vscode.LanguageModelChatMessage.User(
							'Use the most recent tool result to continue. Do not echo raw tool output, raw search listings, <tool_request>, <tool_call>, or <tool_response> blocks. Answer plainly, and only call another tool if more context is truly necessary.'
						)
					],
					options,
					progress,
					token,
					output,
					recoveryAttempt + 1
				);
				return;
			}
			progress.report(new vscode.LanguageModelTextPart('Baky AI zlyhal pri internom tool volani. Skus poziadavku zopakovat.'));
		} else {
			progress.report(new vscode.LanguageModelTextPart(bufferedText));
		}
	} else if (bufferedText) {
		progress.report(new vscode.LanguageModelTextPart(bufferedText));
	}

	for (const toolCall of pendingToolCalls) {
		progress.report(new vscode.LanguageModelToolCallPart(toolCall.callId, toolCall.name, toolCall.input));
	}
}

function toOllamaMessages(messages, callIdToToolName) {
	const result = [];

	for (const message of messages) {
		const role = toOllamaRole(message.role);
		const textParts = [];
		const toolCalls = [];
		const toolResults = [];

		for (const part of message.content || []) {
			if (isTextPart(part)) {
				textParts.push(part.value);
				continue;
			}

			if (isToolCallPart(part)) {
				callIdToToolName.set(part.callId, part.name);
				toolCalls.push({
					function: {
						name: part.name,
						arguments: part.input || {}
					}
				});
				continue;
			}

			if (isToolResultPart(part)) {
				toolResults.push({
					name: callIdToToolName.get(part.callId) || 'tool',
					content: flattenToolResultContent(part.content)
				});
				continue;
			}

			if (part && typeof part.value === 'string') {
				textParts.push(part.value);
			}
		}

		if (toolResults.length) {
			for (const toolResult of toolResults) {
				result.push({
					role: 'tool',
					tool_name: toolResult.name,
					content: toolResult.content
				});
			}
			continue;
		}

		const ollamaMessage = {
			role,
			content: textParts.join('\n\n')
		};

		if (toolCalls.length) {
			ollamaMessage.tool_calls = toolCalls;
		}

		result.push(ollamaMessage);
	}

	return result;
}

function toOllamaTools(tools) {
	return tools.map(tool => ({
		type: 'function',
		function: {
			name: tool.name,
			description: tool.description,
			parameters: tool.inputSchema || { type: 'object', properties: {} }
		}
	}));
}

function toOllamaRole(role) {
	switch (role) {
		case 0:
			return 'system';
		case vscode.LanguageModelChatMessageRole.Assistant:
			return 'assistant';
		case vscode.LanguageModelChatMessageRole.User:
		default:
			return 'user';
	}
}

function isTextPart(part) {
	return Boolean(part) && typeof part.value === 'string' && typeof part.callId === 'undefined';
}

function isToolCallPart(part) {
	return Boolean(part) && typeof part.callId === 'string' && typeof part.name === 'string' && typeof part.input === 'object';
}

function isToolResultPart(part) {
	return Boolean(part) && typeof part.callId === 'string' && Array.isArray(part.content);
}

function flattenMessageContent(content) {
	return (content || []).map(part => {
		if (isTextPart(part)) {
			return part.value;
		}

		if (isToolResultPart(part)) {
			return flattenToolResultContent(part.content);
		}

		if (isToolCallPart(part)) {
			return `${part.name} ${JSON.stringify(part.input || {})}`;
		}

		return '';
	}).filter(Boolean).join('\n\n');
}

function flattenToolResultContent(content) {
	return (content || []).map(part => {
		if (part && typeof part.value === 'string') {
			return part.value;
		}
		if (typeof part === 'string') {
			return part;
		}
		try {
			return JSON.stringify(part);
		} catch {
			return String(part);
		}
	}).filter(Boolean).join('\n\n');
}

function extractToolCallsFromText(text, tools) {
	const normalized = unwrapJsonFence(text);
	if (!normalized) {
		return [];
	}

	const toolNames = new Set((tools || []).map(tool => tool.name));
	const taggedCalls = extractTaggedToolCalls(normalized, toolNames);
	if (taggedCalls.length) {
		return taggedCalls;
	}

	const parsed = tryParseJson(normalized);
	if (parsed) {
		return normalizeToolCalls(Array.isArray(parsed) ? parsed : [parsed], toolNames);
	}

	const inlineCalls = extractInlineJsonToolCalls(normalized, toolNames);
	if (inlineCalls.length) {
		return inlineCalls;
	}

	return [];
}

function extractTaggedToolCalls(text, toolNames) {
	const taggedBlocks = [];
	const tagPattern = /<tool_(?:request|call)>\s*([\s\S]*?)\s*<\/tool_(?:request|call)>/gi;

	for (const match of text.matchAll(tagPattern)) {
		const payload = unwrapJsonFence(match[1]);
		if (!payload) {
			continue;
		}

		const parsed = tryParseJson(payload);
		if (!parsed) {
			continue;
		}

		taggedBlocks.push(...(Array.isArray(parsed) ? parsed : [parsed]));
	}

	if (!taggedBlocks.length) {
		return [];
	}

	return normalizeToolCalls(taggedBlocks, toolNames);
}

function normalizeToolCalls(rawCalls, toolNames) {
	const calls = [];

	for (const rawCall of rawCalls) {
		if (!rawCall || typeof rawCall !== 'object') {
			return [];
		}

		const name = resolveToolNameAlias(getToolCallName(rawCall), toolNames);
		if (!name || !toolNames.has(name)) {
			return [];
		}

		let input = rawCall.arguments ?? rawCall.input ?? rawCall.function?.arguments ?? {};
		if (typeof input === 'string') {
			input = tryParseJson(input) || {};
		}
		if (!input || typeof input !== 'object' || Array.isArray(input)) {
			input = {};
		}

		calls.push({ name, input });
	}

	return calls;
}

function extractInlineJsonToolCalls(text, toolNames) {
	const candidates = [];
	for (const block of findBalancedJsonBlocks(text)) {
		const parsed = tryParseJson(block);
		if (!parsed) {
			continue;
		}

		const normalized = normalizeToolCalls(Array.isArray(parsed) ? parsed : [parsed], toolNames);
		if (normalized.length) {
			candidates.push(...normalized);
		}
	}

	return candidates;
}

function findBalancedJsonBlocks(text) {
	if (typeof text !== 'string' || !text.includes('{')) {
		return [];
	}

	const blocks = [];
	let depth = 0;
	let start = -1;
	let inString = false;
	let escaped = false;

	for (let index = 0; index < text.length; index++) {
		const char = text[index];

		if (escaped) {
			escaped = false;
			continue;
		}

		if (char === '\\') {
			if (inString) {
				escaped = true;
			}
			continue;
		}

		if (char === '"') {
			inString = !inString;
			continue;
		}

		if (inString) {
			continue;
		}

		if (char === '{') {
			if (depth === 0) {
				start = index;
			}
			depth += 1;
			continue;
		}

		if (char === '}') {
			if (depth === 0) {
				continue;
			}
			depth -= 1;
			if (depth === 0 && start !== -1) {
				blocks.push(text.slice(start, index + 1));
				start = -1;
			}
		}
	}

	return blocks;
}

function shouldSuppressRawToolEcho(text) {
	const normalized = text.trim();
	if (!normalized) {
		return false;
	}

	return containsWrappedToolMarkup(normalized)
		|| looksLikeRawJsonToolCall(normalized)
		|| looksLikeEmbeddedJsonToolCall(normalized)
		|| normalized.startsWith('Search query:')
		|| normalized.startsWith('Workspace listing for ')
		|| normalized.startsWith('Directory read for ')
		|| (normalized.startsWith('Path: ') && normalized.includes('\nShowing lines '))
		|| normalized.includes('\n[match] ')
		|| normalized.includes('\n[file]')
		|| normalized.includes('\n[dir] ');
}

function containsWrappedToolMarkup(text) {
	return /<tool_(?:request|response|call)>/i.test(text)
		|| /<\/tool_(?:request|response|call)>/i.test(text);
}

function isSafeImmediateResponsePrefix(text) {
	const normalized = text.trimStart();
	if (!normalized) {
		return false;
	}

	if (containsWrappedToolMarkup(normalized)
		|| looksLikeRawJsonToolCall(normalized)
		|| looksLikeEmbeddedJsonToolCall(normalized)
		|| normalized.startsWith('Search query:')
		|| normalized.startsWith('Workspace listing for ')
		|| normalized.startsWith('Directory read for ')
		|| normalized.startsWith('Path: ')) {
		return false;
	}

	if (/^[{<[]/.test(normalized)) {
		return false;
	}

	return normalized.length >= 32 || /[.!?\n]/.test(normalized);
}

function unwrapJsonFence(text) {
	if (typeof text !== 'string') {
		return '';
	}

	const trimmed = text.trim();
	if (!trimmed) {
		return '';
	}

	const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
	return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

function tryParseJson(text) {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

function getToolCallName(rawCall) {
	if (typeof rawCall.name === 'string') {
		return rawCall.name;
	}
	if (typeof rawCall.tool === 'string') {
		return rawCall.tool;
	}
	if (typeof rawCall.function?.name === 'string') {
		return rawCall.function.name;
	}
	return undefined;
}

function resolveToolNameAlias(name, toolNames) {
	if (typeof name !== 'string' || !name.trim()) {
		return undefined;
	}

	const trimmed = name.trim();
	if (toolNames.has(trimmed)) {
		return trimmed;
	}

	const normalized = trimmed.toLowerCase().replace(/[^a-z0-9_-]/g, '');
	const aliasedName = TOOL_NAME_ALIASES.get(normalized);
	if (aliasedName && toolNames.has(aliasedName)) {
		return aliasedName;
	}

	return trimmed;
}

function looksLikeRawJsonToolCall(text) {
	const parsed = tryParseJson(unwrapJsonFence(text));
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
		return false;
	}

	return Boolean(getToolCallName(parsed) && ('arguments' in parsed || 'input' in parsed || 'function' in parsed));
}

function looksLikeEmbeddedJsonToolCall(text) {
	return findBalancedJsonBlocks(text).some(block => looksLikeRawJsonToolCall(block));
}

async function listWorkspaceEntries(input, token) {
	const target = resolveWorkspaceTarget(input?.path, { allowEmptyPath: true, preferDirectory: true });
	const recursive = input?.recursive === true;
	const includeHidden = input?.includeHidden === true;
	const requestedDepth = Number.isInteger(input?.maxDepth) ? input.maxDepth : (recursive ? 3 : 1);
	const maxDepth = Math.max(0, Math.min(requestedDepth, MAX_LIST_DEPTH));
	const entries = [];

	await collectWorkspaceEntries(target, entries, {
		currentDepth: 0,
		maxDepth,
		includeHidden,
		token
	});

	const text = [
		`Workspace listing for ${target.label}:`,
		entries.length ? entries.join('\n') : '(empty)'
	].join('\n');

	return {
		summary: `${target.label} (${entries.length} entries)`,
		text
	};
}

async function searchWorkspace(input, token) {
	if (typeof input?.query !== 'string' || !input.query.trim()) {
		throw new Error('query must be a non-empty string');
	}

	const target = resolveWorkspaceTarget(input?.path, { allowEmptyPath: true, preferDirectory: true });
	const query = input.query.trim();
	const queryLower = query.toLowerCase();
	const maxResults = clampInteger(input?.maxResults, 1, MAX_SEARCH_RESULTS, 12);
	const includeContent = input?.includeContent !== false;
	const filePattern = typeof input?.filePattern === 'string' && input.filePattern.trim()
		? input.filePattern.trim()
		: '**/*';
	const excludePattern = typeof input?.excludePattern === 'string' && input.excludePattern.trim()
		? input.excludePattern.trim()
		: '**/{node_modules,.git,.build,out,dist}/**';
	const files = await vscode.workspace.findFiles(
		new vscode.RelativePattern(target.uri.fsPath, filePattern),
		excludePattern,
		Math.max(maxResults * 6, 30)
	);

	const results = [];
	for (const file of files) {
		if (token?.isCancellationRequested || results.length >= maxResults) {
			break;
		}

		const relative = path.relative(target.workspaceFolder.uri.fsPath, file.fsPath).replace(/\\/g, '/');
		const filenameMatch = path.basename(file.fsPath).toLowerCase().includes(queryLower)
			|| relative.toLowerCase().includes(queryLower);

		if (!isLikelyTextFile(file.fsPath)) {
			if (filenameMatch) {
				results.push(`[name] ${target.workspaceFolder.name}/${relative}`);
			}
			continue;
		}

		if (!includeContent) {
			if (filenameMatch) {
				results.push(`[name] ${target.workspaceFolder.name}/${relative}`);
			}
			continue;
		}

		const match = await findFileContentMatch(file, queryLower, token);
		if (match) {
			results.push(`[match] ${target.workspaceFolder.name}/${relative}${match.line ? `:${match.line}` : ''}\n${match.preview}`);
			continue;
		}

		if (filenameMatch) {
			results.push(`[name] ${target.workspaceFolder.name}/${relative}`);
		}
	}

	return {
		summary: `${query} (${results.length} result${results.length === 1 ? '' : 's'})`,
		text: [
			`Search query: ${query}`,
			`Scope: ${target.label}`,
			results.length ? '' : 'No matches found.',
			results.join('\n\n')
		].filter(Boolean).join('\n')
	};
}

async function findFileContentMatch(file, queryLower, token) {
	const text = await readTextFileSafe(file, token);
	if (!text) {
		return undefined;
	}

	const lines = text.split(/\r?\n/);
	for (let index = 0; index < lines.length; index++) {
		if (token?.isCancellationRequested) {
			return undefined;
		}

		if (lines[index].toLowerCase().includes(queryLower)) {
			return {
				line: index + 1,
				preview: truncate(lines[index], 240)
			};
		}
	}

	return undefined;
}

async function readDirectoryText(input, token) {
	const target = resolveWorkspaceTarget(input?.path, { preferDirectory: true });
	const maxFiles = clampInteger(input?.maxFiles, 1, MAX_DIRECTORY_FILES, 6);
	const maxLinesPerFile = clampInteger(input?.maxLinesPerFile, 10, MAX_DIRECTORY_LINES_PER_FILE, 60);
	const includeHidden = input?.includeHidden === true;
	const recursive = input?.recursive !== false;
	const files = [];

	await collectDirectoryFiles(target.uri, files, {
		token,
		includeHidden,
		recursive,
		currentDepth: 0,
		maxDepth: recursive ? MAX_LIST_DEPTH : 0
	});

	const pickedFiles = files
		.filter(file => isLikelyTextFile(file.fsPath))
		.slice(0, maxFiles);

	const sections = [];
	for (const file of pickedFiles) {
		if (token?.isCancellationRequested) {
			break;
		}

		const text = await readTextFileSafe(file, token);
		if (typeof text !== 'string') {
			continue;
		}

		const relative = path.relative(target.workspaceFolder.uri.fsPath, file.fsPath).replace(/\\/g, '/');
		const lines = text.split(/\r?\n/);
		const shown = lines.slice(0, maxLinesPerFile);
		sections.push([
			`File: ${target.workspaceFolder.name}/${relative}`,
			`Showing ${shown.length} of ${lines.length} line(s)`,
			'```',
			shown.join('\n'),
			lines.length > shown.length ? '...[truncated]' : '',
			'```'
		].filter(Boolean).join('\n'));
	}

	return {
		summary: `${target.label} (${sections.length} file${sections.length === 1 ? '' : 's'})`,
		text: [
			`Directory read for ${target.label}`,
			sections.length ? '' : 'No readable text/code files found in this folder.',
			sections.join('\n\n')
		].filter(Boolean).join('\n')
	};
}

async function getRepositoryOverview(input, token) {
	const target = resolveWorkspaceTarget(input?.path, { allowEmptyPath: true, preferDirectory: true });
	const repoRootUri = await resolveRepositoryRoot(target.uri, target.workspaceFolder.uri.fsPath);
	const repoLabel = formatWorkspaceLabel(target.workspaceFolder, repoRootUri.fsPath);
	const rootEntries = await vscode.workspace.fs.readDirectory(repoRootUri);
	const sortedEntries = [...rootEntries].sort((left, right) => left[0].localeCompare(right[0]));
	const directories = sortedEntries.filter(([, type]) => type === vscode.FileType.Directory).map(([name]) => name);
	const files = sortedEntries.filter(([, type]) => type === vscode.FileType.File).map(([name]) => name);
	const rootPreview = [];
	const previewLimit = clampInteger(input?.maxEntries, 5, 40, 20);

	for (const [name, type] of sortedEntries.slice(0, previewLimit)) {
		rootPreview.push(`${type === vscode.FileType.Directory ? '[dir] ' : '[file]'}${name}`);
	}

	const manifestNames = [];
	const stackHints = new Set();
	const details = [];

	const readmeName = files.find(name => /^readme(\.|$)/i.test(name));
	const packageJsonName = files.find(name => name.toLowerCase() === 'package.json');
	const pyprojectName = files.find(name => name.toLowerCase() === 'pyproject.toml');
	const cargoName = files.find(name => name.toLowerCase() === 'cargo.toml');
	const goModName = files.find(name => name.toLowerCase() === 'go.mod');
	const composerName = files.find(name => name.toLowerCase() === 'composer.json');
	const pomName = files.find(name => name.toLowerCase() === 'pom.xml');
	const gradleName = files.find(name => /^build\.gradle(\.kts)?$/i.test(name));
	const tsConfigName = files.find(name => /^tsconfig(\..+)?\.json$/i.test(name));
	const viteConfigName = files.find(name => /^vite\.config\./i.test(name));
	const nextConfigName = files.find(name => /^next\.config\./i.test(name));

	if (packageJsonName) {
		manifestNames.push(packageJsonName);
		stackHints.add('Node');
		const text = await readTextFileSafe(vscode.Uri.joinPath(repoRootUri, packageJsonName), token);
		if (text) {
			details.push(summarizePackageJson(text));
		}
	}
	if (pyprojectName) {
		manifestNames.push(pyprojectName);
		stackHints.add('Python');
		const text = await readTextFileSafe(vscode.Uri.joinPath(repoRootUri, pyprojectName), token);
		if (text) {
			details.push(summarizeTomlProject('pyproject.toml', text));
		}
	}
	if (cargoName) {
		manifestNames.push(cargoName);
		stackHints.add('Rust');
		const text = await readTextFileSafe(vscode.Uri.joinPath(repoRootUri, cargoName), token);
		if (text) {
			details.push(summarizeTomlProject('Cargo.toml', text));
		}
	}
	if (goModName) {
		manifestNames.push(goModName);
		stackHints.add('Go');
		const text = await readTextFileSafe(vscode.Uri.joinPath(repoRootUri, goModName), token);
		if (text) {
			details.push(summarizeGoMod(text));
		}
	}
	if (composerName) {
		manifestNames.push(composerName);
		stackHints.add('PHP');
	}
	if (pomName || gradleName) {
		stackHints.add('Java');
	}
	if (tsConfigName || viteConfigName || nextConfigName) {
		stackHints.add('TypeScript');
	}

	const interestingDirectories = directories.filter(name => isInterestingSourceDirectoryName(name));
	const readmeText = readmeName
		? await readTextFileSafe(vscode.Uri.joinPath(repoRootUri, readmeName), token)
		: undefined;
	const repoRootRelative = path.relative(target.workspaceFolder.uri.fsPath, repoRootUri.fsPath) || '.';
	const repoRootPath = repoRootRelative === '.'
		? target.workspaceFolder.uri.fsPath
		: path.join(target.workspaceFolder.uri.fsPath, repoRootRelative);

	return {
		summary: `${repoLabel} (${directories.length} dirs, ${files.length} files at root)`,
		text: [
			`Repository overview for ${repoLabel}`,
			`Workspace root: ${target.workspaceFolder.uri.fsPath}`,
			`Repository root: ${repoRootPath}`,
			stackHints.size ? `Detected stack: ${Array.from(stackHints).sort().join(', ')}` : 'Detected stack: unknown',
			manifestNames.length ? `Important root files: ${manifestNames.join(', ')}` : '',
			interestingDirectories.length ? `Important directories: ${interestingDirectories.join(', ')}` : '',
			details.length ? '' : '',
			...details,
			readmeText ? '' : '',
			readmeText ? `README excerpt:\n${summarizeReadme(readmeText)}` : '',
			'',
			'Root entries:',
			rootPreview.length ? rootPreview.join('\n') : '(empty)'
		].filter(Boolean).join('\n')
	};
}

async function readWorkspaceDiagnostics(input, token) {
	const severityFilter = normalizeSeverityFilter(input?.severity);
	const maxProblems = clampInteger(input?.maxProblems, 1, 100, 20);
	const activeOnly = input?.scope === 'active';
	let scopeLabel = activeOnly ? 'active editor' : 'workspace';
	let matchesScope = uri => isUriInsideAnyWorkspace(uri);

	if (typeof input?.path === 'string' && input.path.trim()) {
		const target = resolveWorkspaceTarget(input.path, { allowEmptyPath: true });
		scopeLabel = target.label;
		const targetStat = await safeStat(target.uri);
		if (targetStat?.type === vscode.FileType.Directory) {
			matchesScope = uri => isInsideWorkspace(uri.fsPath, target.uri.fsPath);
		} else {
			const targetPath = path.resolve(target.uri.fsPath);
			matchesScope = uri => path.resolve(uri.fsPath) === targetPath;
		}
	} else if (activeOnly) {
		const activeUri = vscode.window.activeTextEditor?.document?.uri;
		if (activeUri?.fsPath) {
			scopeLabel = activeUri.fsPath;
			const activePath = path.resolve(activeUri.fsPath);
			matchesScope = uri => path.resolve(uri.fsPath) === activePath;
		}
	}

	const problems = [];
	const counts = { error: 0, warning: 0, info: 0, hint: 0 };
	for (const [uri, diagnostics] of vscode.languages.getDiagnostics()) {
		if (token?.isCancellationRequested) {
			break;
		}
		if (!uri?.fsPath || !matchesScope(uri)) {
			continue;
		}
		for (const diagnostic of diagnostics) {
			const severity = diagnosticSeverityLabel(diagnostic.severity);
			counts[severity] += 1;
			if (severityFilter !== 'all' && severity !== severityFilter) {
				continue;
			}
			problems.push({
				uri,
				severity,
				line: diagnostic.range.start.line + 1,
				column: diagnostic.range.start.character + 1,
				message: diagnostic.message,
				source: diagnostic.source,
				code: typeof diagnostic.code === 'string' || typeof diagnostic.code === 'number'
					? diagnostic.code
					: diagnostic.code?.value
			});
		}
	}

	problems.sort((left, right) => {
		const severityOrder = diagnosticSeverityOrder(left.severity) - diagnosticSeverityOrder(right.severity);
		if (severityOrder !== 0) {
			return severityOrder;
		}
		const pathOrder = left.uri.fsPath.localeCompare(right.uri.fsPath);
		if (pathOrder !== 0) {
			return pathOrder;
		}
		return left.line - right.line;
	});

	const shownProblems = problems.slice(0, maxProblems);
	return {
		summary: `${scopeLabel} (${problems.length} problem${problems.length === 1 ? '' : 's'})`,
		text: [
			`Diagnostics for ${scopeLabel}`,
			`Counts: error=${counts.error}, warning=${counts.warning}, info=${counts.info}, hint=${counts.hint}`,
			problems.length > shownProblems.length ? `Showing ${shownProblems.length} of ${problems.length} problems.` : '',
			shownProblems.length
				? ''
				: 'No matching diagnostics found.',
			...shownProblems.map(problem => {
				const workspaceLabel = getWorkspaceFileLabel(problem.uri);
				const sourceBits = [problem.source, problem.code].filter(Boolean).join(':');
				return `[${problem.severity}] ${workspaceLabel}:${problem.line}:${problem.column} ${truncate(problem.message.replace(/\s+/g, ' '), 260)}${sourceBits ? ` (${sourceBits})` : ''}`;
			})
		].filter(Boolean).join('\n')
	};
}

async function runWorkspaceApp(input, token, output) {
	const target = resolveWorkspaceTarget(input?.path, { allowEmptyPath: true, preferDirectory: true });
	const repoRootUri = await resolveRepositoryRoot(target.uri, target.workspaceFolder.uri.fsPath);
	const repoLabel = formatWorkspaceLabel(target.workspaceFolder, repoRootUri.fsPath);
	const existingRun = activeWorkspaceRuns.get(repoRootUri.fsPath);

	if (existingRun && input?.restart !== true) {
		const existingOutput = await tryReadActiveRunOutput(existingRun, token);
		if (existingOutput) {
			const existingUrl = normalizeDetectedUrl(extractDetectedUrl(existingOutput) || existingRun.url);
			if (existingUrl && input?.openBrowser !== false) {
				await vscode.env.openExternal(vscode.Uri.parse(existingUrl));
			}
			return {
				summary: `app already running for ${repoLabel}`,
				text: [
					`App for ${repoLabel} is already running.`,
					existingRun.script ? `Script: ${existingRun.script}` : '',
					existingRun.command ? `Command: \`${existingRun.command}\`` : '',
					existingRun.terminalId ? `Background terminal ID: ${existingRun.terminalId}` : '',
					existingUrl ? `Detected URL: ${existingUrl}` : '',
					existingOutput ? `Latest terminal output:\n${truncate(existingOutput, 5000)}` : ''
				].filter(Boolean).join('\n\n')
			};
		}
		activeWorkspaceRuns.delete(repoRootUri.fsPath);
	}

	if (existingRun && input?.restart === true && existingRun.terminalId) {
		await tryInvokeAgentTool('kill_terminal', { id: existingRun.terminalId }, token, output);
		activeWorkspaceRuns.delete(repoRootUri.fsPath);
	}

	const packageJsonUri = vscode.Uri.joinPath(repoRootUri, 'package.json');
	const packageJsonText = await readTextFileSafe(packageJsonUri, token);
	if (packageJsonText) {
		const packageJson = parseJsonSafe(packageJsonText);
		if (!packageJson) {
			throw new Error(`package.json in ${repoLabel} could not be parsed.`);
		}
		return await runNodeWorkspaceApp(repoRootUri, repoLabel, packageJson, input, token, output);
	}

	const staticHtmlResult = await tryOpenStaticHtmlApp(repoRootUri, repoLabel, input);
	if (staticHtmlResult) {
		return staticHtmlResult;
	}

	throw new Error(`Baky AI nenasiel v ${repoLabel} package.json ani otvoritelnu index.html stranku, tak nema co realne spustit.`);
}

async function runNodeWorkspaceApp(repoRootUri, repoLabel, packageJson, input, token, output) {
	const scripts = packageJson?.scripts && typeof packageJson.scripts === 'object'
		? packageJson.scripts
		: {};
	const scriptName = resolveRunScriptName(scripts, input?.script);
	if (!scriptName) {
		const staticHtmlResult = await tryOpenStaticHtmlApp(repoRootUri, repoLabel, input);
		if (staticHtmlResult) {
			return staticHtmlResult;
		}
		throw new Error(`Baky AI nenasiel vhodny run script v package.json pre ${repoLabel}.`);
	}

	const packageManager = await detectPackageManager(repoRootUri, packageJson);
	const shouldInstall = await shouldInstallDependencies(repoRootUri, packageJson);
	let installText = '';
	if (shouldInstall) {
		const installCommand = buildPackageManagerInstallCommand(packageManager, repoRootUri.fsPath);
		installText = await invokeAgentTool('run_in_terminal', {
			command: installCommand,
			explanation: 'Install project dependencies before starting the app.',
			goal: 'Install dependencies',
			isBackground: false,
			timeout: 0
		}, token);
	}

	const runCommand = buildPackageManagerRunCommand(packageManager, repoRootUri.fsPath, scriptName);
	const runText = await invokeAgentTool('run_in_terminal', {
		command: runCommand,
		explanation: `Start the ${scriptName} script for the project.`,
		goal: `Start ${scriptName} script`,
		isBackground: true,
		timeout: 0
	}, token);
	const terminalId = extractTerminalId(runText);
	let followupText = '';
	if (terminalId) {
		const awaitText = await tryInvokeAgentTool('await_terminal', {
			id: terminalId,
			timeout: 12000
		}, token, output);
		const snapshotText = await tryInvokeAgentTool('get_terminal_output', {
			id: terminalId
		}, token, output);
		followupText = [awaitText, snapshotText]
			.filter(Boolean)
			.join('\n\n')
			.trim();
	}

	const detectedUrl = normalizeDetectedUrl(extractDetectedUrl(`${runText}\n${followupText}`));
	let openedBrowser = false;
	if (detectedUrl && input?.openBrowser !== false) {
		openedBrowser = await vscode.env.openExternal(vscode.Uri.parse(detectedUrl));
	}

	activeWorkspaceRuns.set(repoRootUri.fsPath, {
		terminalId,
		url: detectedUrl,
		script: scriptName,
		command: runCommand,
		startedAt: Date.now()
	});

	return {
		summary: `started ${scriptName} for ${repoLabel}`,
		text: [
			`Started ${scriptName} for ${repoLabel}.`,
			shouldInstall ? 'Dependencies were installed first.' : '',
			`Command: \`${runCommand}\``,
			terminalId ? `Background terminal ID: ${terminalId}` : '',
			detectedUrl ? `Detected URL: ${detectedUrl}` : '',
			openedBrowser ? 'Opened the app URL in the browser.' : '',
			followupText
				? `Terminal output:\n${truncate(followupText, 5000)}`
				: `Terminal start result:\n${truncate(runText, 4000)}`,
			installText ? `Install output:\n${truncate(installText, 3000)}` : ''
		].filter(Boolean).join('\n\n')
	};
}

async function tryOpenStaticHtmlApp(repoRootUri, repoLabel, input) {
	const candidateNames = ['index.html', 'public/index.html', 'src/index.html'];
	for (const relativePath of candidateNames) {
		const candidateUri = vscode.Uri.joinPath(repoRootUri, ...relativePath.split('/'));
		if (await pathExists(candidateUri)) {
			if (input?.openBrowser !== false) {
				await vscode.env.openExternal(candidateUri);
			}
			return {
				summary: `opened static page for ${repoLabel}`,
				text: [
					`Opened static page for ${repoLabel}.`,
					`File: ${candidateUri.fsPath}`
				].join('\n\n')
			};
		}
	}
	return undefined;
}

async function tryReadActiveRunOutput(existingRun, token) {
	if (!existingRun?.terminalId) {
		return '';
	}
	return await tryInvokeAgentTool('get_terminal_output', { id: existingRun.terminalId }, token);
}

async function invokeAgentTool(name, input, token) {
	const text = await tryInvokeAgentTool(name, input, token);
	if (!text) {
		throw new Error(`Tool ${name} did not return any output.`);
	}
	return text;
}

async function tryInvokeAgentTool(name, input, token, output) {
	if (!activeToolInvocationToken) {
		throw new Error(`No active tool invocation token for ${name}.`);
	}
	if (!vscode.lm.tools.some(tool => tool.name === name)) {
		throw new Error(`Required IDE tool is not available: ${name}.`);
	}
	try {
		const result = await vscode.lm.invokeTool(name, {
			input,
			toolInvocationToken: activeToolInvocationToken
		}, token);
		return flattenToolResultContent(result.content);
	} catch (error) {
		output?.appendLine?.(`[tool:${name}] nested invoke failed: ${String(error?.stack || error)}`);
		return '';
	}
}

function parseJsonSafe(text) {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

async function detectPackageManager(repoRootUri, packageJson) {
	const packageManagerField = typeof packageJson?.packageManager === 'string'
		? packageJson.packageManager.split('@')[0].trim().toLowerCase()
		: '';
	if (packageManagerField === 'pnpm' || packageManagerField === 'yarn' || packageManagerField === 'bun' || packageManagerField === 'npm') {
		return packageManagerField;
	}

	const candidates = [
		['pnpm-lock.yaml', 'pnpm'],
		['yarn.lock', 'yarn'],
		['bun.lockb', 'bun'],
		['bun.lock', 'bun'],
		['package-lock.json', 'npm']
	];
	for (const [filename, manager] of candidates) {
		if (await pathExists(vscode.Uri.joinPath(repoRootUri, filename))) {
			return manager;
		}
	}
	return 'npm';
}

async function shouldInstallDependencies(repoRootUri, packageJson) {
	const dependencyCount = Object.keys(packageJson?.dependencies || {}).length + Object.keys(packageJson?.devDependencies || {}).length;
	if (dependencyCount === 0) {
		return false;
	}
	return !(await pathExists(vscode.Uri.joinPath(repoRootUri, 'node_modules')));
}

function resolveRunScriptName(scripts, requestedScript) {
	if (typeof requestedScript === 'string' && requestedScript.trim() && scripts[requestedScript.trim()]) {
		return requestedScript.trim();
	}
	const scriptNames = Object.keys(scripts || {});
	const preferredNames = ['dev', 'start', 'serve', 'server', 'preview', 'test-server'];
	for (const candidate of preferredNames) {
		if (scriptNames.includes(candidate)) {
			return candidate;
		}
	}
	return scriptNames.find(name => /(dev|start|serve|server|preview)/i.test(name)) || undefined;
}

function buildPackageManagerInstallCommand(packageManager, repoRootPath) {
	const repoPath = quoteShellPath(repoRootPath);
	switch (packageManager) {
		case 'pnpm':
			return `pnpm --dir ${repoPath} install`;
		case 'yarn':
			return `yarn --cwd ${repoPath} install`;
		case 'bun':
			return `bun --cwd ${repoPath} install`;
		case 'npm':
		default:
			return `npm --prefix ${repoPath} install`;
	}
}

function buildPackageManagerRunCommand(packageManager, repoRootPath, scriptName) {
	const repoPath = quoteShellPath(repoRootPath);
	switch (packageManager) {
		case 'pnpm':
			return `pnpm --dir ${repoPath} run ${scriptName}`;
		case 'yarn':
			return `yarn --cwd ${repoPath} ${scriptName}`;
		case 'bun':
			return `bun --cwd ${repoPath} run ${scriptName}`;
		case 'npm':
		default:
			return `npm --prefix ${repoPath} run ${scriptName}`;
	}
}

function quoteShellPath(fsPath) {
	return `"${String(fsPath || '').replace(/\\/g, '/').replace(/"/g, '\\"')}"`;
}

function extractTerminalId(text) {
	const match = String(text || '').match(/\bID=([0-9a-fA-F-]{36})\b/);
	return match ? match[1] : '';
}

function extractDetectedUrl(text) {
	const match = String(text || '').match(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?[^\s'"`)]*/i);
	return match ? match[0] : '';
}

function normalizeDetectedUrl(url) {
	const normalized = String(url || '').trim();
	if (!normalized) {
		return '';
	}
	return normalized.replace('0.0.0.0', '127.0.0.1');
}

async function collectWorkspaceEntries(target, entries, options) {
	if (options.token?.isCancellationRequested || entries.length >= MAX_LIST_ENTRIES) {
		return;
	}

	const children = await vscode.workspace.fs.readDirectory(target.uri);
	const sorted = [...children].sort((left, right) => {
		if (left[1] === right[1]) {
			return left[0].localeCompare(right[0]);
		}
		if (left[1] === vscode.FileType.Directory) {
			return -1;
		}
		if (right[1] === vscode.FileType.Directory) {
			return 1;
		}
		return left[0].localeCompare(right[0]);
	});

	for (const [name, type] of sorted) {
		if (entries.length >= MAX_LIST_ENTRIES) {
			break;
		}
		if (!options.includeHidden && name.startsWith('.')) {
			continue;
		}

		const childUri = vscode.Uri.joinPath(target.uri, name);
		const relative = path.relative(target.workspaceFolder.uri.fsPath, childUri.fsPath) || '.';
		const isDirectory = type === vscode.FileType.Directory;
		entries.push(`${isDirectory ? '[dir] ' : '[file]'}${relative}`);

		if (isDirectory && options.currentDepth < options.maxDepth) {
			await collectWorkspaceEntries({
				...target,
				uri: childUri
			}, entries, {
				...options,
				currentDepth: options.currentDepth + 1
			});
		}
	}
}

async function collectDirectoryFiles(directoryUri, files, options) {
	if (options.token?.isCancellationRequested || files.length >= MAX_LIST_ENTRIES) {
		return;
	}

	const entries = await vscode.workspace.fs.readDirectory(directoryUri);
	for (const [name, type] of entries) {
		if (options.token?.isCancellationRequested || files.length >= MAX_LIST_ENTRIES) {
			return;
		}
		if (!options.includeHidden && name.startsWith('.')) {
			continue;
		}

		const child = vscode.Uri.joinPath(directoryUri, name);
		if (type === vscode.FileType.File) {
			files.push(child);
			continue;
		}

		if (type === vscode.FileType.Directory && options.recursive && options.currentDepth < options.maxDepth && !isIgnoredDirectoryName(name)) {
			await collectDirectoryFiles(child, files, {
				...options,
				currentDepth: options.currentDepth + 1
			});
		}
	}
}

async function readWorkspaceFile(input, token) {
	const target = await resolveReadableWorkspaceFileTarget(input?.path);
	const bytes = await vscode.workspace.fs.readFile(target.uri);
	if (token?.isCancellationRequested) {
		throw new Error('Cancelled');
	}

	const text = new TextDecoder().decode(bytes);
	const lines = text.split(/\r?\n/);
	const startLine = clampLineNumber(input?.startLine, 1, lines.length || 1);
	const requestedEndLine = Number.isInteger(input?.endLine) ? input.endLine : Math.min(lines.length || 1, startLine + MAX_READ_LINES - 1);
	const endLine = clampLineNumber(requestedEndLine, startLine, lines.length || startLine);
	const slice = lines.slice(startLine - 1, endLine);
	const body = slice.map((line, index) => `${startLine + index} | ${line}`).join('\n');
	const truncated = endLine < lines.length;

	return {
		summary: `${target.label} lines ${startLine}-${endLine}`,
		text: [
			`Path: ${target.label}`,
			`Showing lines ${startLine}-${endLine} of ${lines.length}`,
			truncated ? 'Output was truncated. Read another range if needed.' : '',
			'',
			body
		].filter(Boolean).join('\n')
	};
}

async function resolveReadableWorkspaceFileTarget(rawPath) {
	const target = resolveWorkspaceTarget(rawPath);
	if (await pathExists(target.uri)) {
		return target;
	}

	const fallback = await findWorkspaceFileFallback(rawPath);
	if (fallback) {
		return fallback;
	}

	return target;
}

async function readTextFileSafe(uri, token) {
	try {
		const stat = await vscode.workspace.fs.stat(uri);
		if (stat.size > MAX_FILE_BYTES) {
			return undefined;
		}
		if (token?.isCancellationRequested) {
			return undefined;
		}

		const bytes = await vscode.workspace.fs.readFile(uri);
		return new TextDecoder().decode(bytes);
	} catch {
		return undefined;
	}
}

async function writeWorkspaceFile(input, token) {
	if (typeof input?.content !== 'string') {
		throw new Error('content must be a string');
	}

	const target = resolveWorkspaceTarget(input?.path);
	const exists = await pathExists(target.uri);
	const overwrite = input?.overwrite === true;
	if (exists && !overwrite) {
		throw new Error(`File already exists: ${target.label}. Read it first and call again with overwrite=true if you want to replace it.`);
	}

	const parent = vscode.Uri.file(path.dirname(target.uri.fsPath));
	await vscode.workspace.fs.createDirectory(parent);
	if (token?.isCancellationRequested) {
		throw new Error('Cancelled');
	}

	await vscode.workspace.fs.writeFile(target.uri, new TextEncoder().encode(input.content));
	return {
		summary: `${exists ? 'updated' : 'created'} ${target.label}`,
		text: `${exists ? 'Updated' : 'Created'} ${target.label} (${input.content.length} characters).`
	};
}

async function createWorkspaceDirectory(input, token) {
	const target = resolveWorkspaceTarget(input?.path, { preferDirectory: true });
	if (token?.isCancellationRequested) {
		throw new Error('Cancelled');
	}

	await vscode.workspace.fs.createDirectory(target.uri);
	return {
		summary: `created folder ${target.label}`,
		text: `Created folder ${target.label}.`
	};
}

function resolveWorkspaceTarget(rawPath, options = {}) {
	const folders = vscode.workspace.workspaceFolders || [];
	if (!folders.length) {
		throw new Error('Open a workspace folder first so Baky AI can work with files.');
	}

	const requestedPath = normalizeWorkspaceInputPath(rawPath, folders);
	let candidatePath;
	if (!requestedPath && options.allowEmptyPath) {
		candidatePath = folders[0].uri.fsPath;
	} else if (!requestedPath) {
		throw new Error('A workspace-relative path is required.');
	} else if (isWorkspaceStyleAbsolutePath(requestedPath)) {
		const strippedPath = requestedPath.replace(/^[/\\]+/, '');
		const matchedFolder = findWorkspaceFolderByName(strippedPath, folders);
		if (matchedFolder?.restPath) {
			candidatePath = path.join(matchedFolder.folder.uri.fsPath, matchedFolder.restPath);
		} else if (matchedFolder?.folder) {
			candidatePath = matchedFolder.folder.uri.fsPath;
		} else {
			candidatePath = path.join(folders[0].uri.fsPath, strippedPath);
		}
	} else if (path.isAbsolute(requestedPath)) {
		candidatePath = path.normalize(requestedPath);
	} else {
		const matchedFolder = findWorkspaceFolderByName(requestedPath, folders);
		if (matchedFolder?.restPath) {
			candidatePath = path.join(matchedFolder.folder.uri.fsPath, matchedFolder.restPath);
		} else if (matchedFolder?.folder) {
			candidatePath = matchedFolder.folder.uri.fsPath;
		} else {
			candidatePath = path.join(folders[0].uri.fsPath, requestedPath);
		}
	}

	const workspaceFolder = folders.find(folder => isInsideWorkspace(candidatePath, folder.uri.fsPath));
	if (!workspaceFolder) {
		throw new Error(`Path must stay inside the open workspace: ${requestedPath || '(workspace root)'}`);
	}

	const normalizedPath = options.preferDirectory && requestedPath.endsWith(path.sep)
		? path.join(candidatePath)
		: candidatePath;
	const relativePath = path.relative(workspaceFolder.uri.fsPath, normalizedPath) || '.';

	return {
		uri: vscode.Uri.file(normalizedPath),
		workspaceFolder,
		label: `${workspaceFolder.name}/${relativePath}`.replace(/\\/g, '/')
	};
}

function normalizeWorkspaceInputPath(rawPath, folders) {
	if (typeof rawPath !== 'string') {
		return '';
	}

	let requestedPath = rawPath.trim();
	if (!requestedPath) {
		return '';
	}

	requestedPath = requestedPath.replace(/^[`'"]+|[`'"]+$/g, '');
	return rewriteWorkspacePlaceholderPath(requestedPath, folders);
}

function rewriteWorkspacePlaceholderPath(requestedPath, folders) {
	const workspaceRoot = folders[0]?.uri?.fsPath;
	if (!workspaceRoot || typeof requestedPath !== 'string' || !requestedPath.trim()) {
		return requestedPath;
	}

	const normalized = requestedPath.replace(/\\/g, '/').replace(/\/+/g, '/').trim();
	const lower = normalized.toLowerCase();
	const placeholderPrefixes = [
		'c:/path/to/your/project',
		'c:/path/to/project',
		'/path/to/your/project',
		'/path/to/project',
		'path/to/your/project',
		'path/to/project'
	];

	for (const prefix of placeholderPrefixes) {
		if (lower === prefix) {
			return workspaceRoot;
		}

		if (lower.startsWith(`${prefix}/`)) {
			const remainder = normalized.slice(prefix.length + 1);
			return path.join(workspaceRoot, ...remainder.split('/').filter(Boolean));
		}
	}

	return requestedPath;
}

function isWorkspaceStyleAbsolutePath(requestedPath) {
	return /^[\\/]/.test(requestedPath) && !/^[a-zA-Z]:[\\/]/.test(requestedPath);
}

function normalizeToolCallInput(toolName, rawInput) {
	if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
		return {};
	}

	const input = { ...rawInput };
	const folders = vscode.workspace.workspaceFolders || [];
	if (!folders.length) {
		return input;
	}

	if (WORKSPACE_PATH_TOOL_NAMES.has(toolName) && typeof input.path === 'string') {
		input.path = normalizeWorkspaceInputPath(input.path, folders);
	}

	if (toolName === 'run_in_terminal' && typeof input.command === 'string') {
		input.command = rewriteWorkspacePlaceholderInCommand(input.command, folders[0].uri.fsPath);
	}

	return input;
}

function rewriteWorkspacePlaceholderInCommand(command, workspaceRoot) {
	if (typeof command !== 'string' || !command.trim() || !workspaceRoot) {
		return command;
	}

	const nativeRoot = workspaceRoot;
	const posixRoot = workspaceRoot.replace(/\\/g, '/');
	return command
		.replace(/[a-zA-Z]:\\path\\to\\your\\project/gi, nativeRoot)
		.replace(/[a-zA-Z]:\/path\/to\/your\/project/gi, posixRoot)
		.replace(/\/path\/to\/your\/project/gi, posixRoot)
		.replace(/\bpath\/to\/your\/project\b/gi, posixRoot)
		.replace(/\bpath\\to\\your\\project\b/gi, nativeRoot);
}

function findWorkspaceFolderByName(requestedPath, folders) {
	const parts = requestedPath.split(/[\\/]/).filter(Boolean);
	if (!parts.length) {
		return undefined;
	}

	const folder = folders.find(item => item.name.toLowerCase() === parts[0].toLowerCase());
	if (!folder) {
		return undefined;
	}

	return {
		folder,
		restPath: parts.slice(1).join(path.sep)
	};
}

async function findWorkspaceFileFallback(rawPath) {
	if (typeof rawPath !== 'string' || !rawPath.trim()) {
		return undefined;
	}

	const requestedPath = rawPath.trim().replace(/\\/g, '/');
	const requestedBasename = path.basename(requestedPath).toLowerCase();
	if (!requestedBasename) {
		return undefined;
	}

	const folders = vscode.workspace.workspaceFolders || [];
	const matches = [];
	for (const folder of folders) {
		const found = await vscode.workspace.findFiles(
			new vscode.RelativePattern(folder, `**/${requestedBasename}`),
			'**/{node_modules,.git,.build,out,dist}/**',
			8
		);

		for (const uri of found) {
			const relative = path.relative(folder.uri.fsPath, uri.fsPath).replace(/\\/g, '/');
			matches.push({
				uri,
				workspaceFolder: folder,
				label: `${folder.name}/${relative}`.replace(/\\/g, '/'),
				relative
			});
		}
	}

	if (!matches.length) {
		return undefined;
	}

	const normalizedRequested = requestedPath.toLowerCase();
	const suffixMatches = matches.filter(match =>
		match.relative.toLowerCase() === normalizedRequested ||
		match.relative.toLowerCase().endsWith(`/${normalizedRequested}`) ||
		path.basename(match.relative).toLowerCase() === requestedBasename
	);

	if (suffixMatches.length === 1) {
		return suffixMatches[0];
	}

	if (matches.length === 1) {
		return matches[0];
	}

	return undefined;
}

function isInsideWorkspace(candidatePath, rootPath) {
	const relative = path.relative(path.resolve(rootPath), path.resolve(candidatePath));
	return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function isLikelyTextFile(filePath) {
	const ext = path.extname(filePath).toLowerCase();
	if (!ext) {
		const basename = path.basename(filePath).toLowerCase();
		return [
			'readme',
			'license',
			'dockerfile',
			'makefile',
			'procfile'
		].includes(basename);
	}

	return new Set([
		'.js', '.cjs', '.mjs', '.ts', '.cts', '.mts', '.jsx', '.tsx',
		'.json', '.jsonc', '.md', '.txt', '.html', '.htm', '.css', '.scss', '.sass', '.less',
		'.yml', '.yaml', '.xml', '.svg', '.env', '.gitignore',
		'.py', '.rb', '.php', '.java', '.kt', '.go', '.rs', '.cs', '.cpp', '.c', '.h', '.hpp',
		'.sh', '.ps1', '.bat', '.cmd', '.sql', '.toml', '.ini', '.conf', '.config', '.vue', '.svelte'
	]).has(ext);
}

function isIgnoredDirectoryName(name) {
	return new Set([
		'node_modules',
		'.git',
		'.build',
		'out',
		'dist',
		'coverage'
	]).has(name.toLowerCase());
}

async function pathExists(uri) {
	try {
		await vscode.workspace.fs.stat(uri);
		return true;
	} catch {
		return false;
	}
}

async function safeStat(uri) {
	try {
		return await vscode.workspace.fs.stat(uri);
	} catch {
		return undefined;
	}
}

async function safeReadDirectory(uri) {
	try {
		return await vscode.workspace.fs.readDirectory(uri);
	} catch {
		return [];
	}
}

async function resolveRepositoryRoot(targetUri, workspaceRootPath) {
	let currentPath = targetUri.fsPath;
	const targetStat = await safeStat(targetUri);
	if (targetStat?.type === vscode.FileType.File) {
		currentPath = path.dirname(currentPath);
	}

	const workspaceRoot = path.resolve(workspaceRootPath);
	while (isInsideWorkspace(currentPath, workspaceRoot)) {
		if (await pathExists(vscode.Uri.file(path.join(currentPath, '.git')))) {
			return vscode.Uri.file(currentPath);
		}
		if (path.resolve(currentPath) === workspaceRoot) {
			break;
		}
		const parentPath = path.dirname(currentPath);
		if (parentPath === currentPath) {
			break;
		}
		currentPath = parentPath;
	}

	const nestedCandidate = await resolveNestedRepositoryCandidate(workspaceRoot);
	return nestedCandidate || vscode.Uri.file(workspaceRoot);
}

async function resolveNestedRepositoryCandidate(workspaceRootPath) {
	const workspaceRootUri = vscode.Uri.file(workspaceRootPath);
	const entries = await safeReadDirectory(workspaceRootUri);
	const meaningfulDirectories = entries.filter(([name, type]) =>
		type === vscode.FileType.Directory &&
		!name.startsWith('.') &&
		!isIgnoredDirectoryName(name)
	);

	if (meaningfulDirectories.length !== 1) {
		return undefined;
	}

	const candidateUri = vscode.Uri.joinPath(workspaceRootUri, meaningfulDirectories[0][0]);
	const candidateEntries = await safeReadDirectory(candidateUri);
	const candidateNames = new Set(candidateEntries.map(([name]) => name.toLowerCase()));
	if (candidateNames.has('.git')
		|| candidateNames.has('package.json')
		|| candidateNames.has('pyproject.toml')
		|| candidateNames.has('cargo.toml')
		|| candidateNames.has('go.mod')
		|| candidateNames.has('composer.json')
		|| candidateNames.has('pom.xml')
		|| Array.from(candidateNames).some(name => name.startsWith('readme'))) {
		return candidateUri;
	}

	return undefined;
}

function formatWorkspaceLabel(workspaceFolder, fsPath) {
	const relativePath = path.relative(workspaceFolder.uri.fsPath, fsPath) || '.';
	return `${workspaceFolder.name}/${relativePath}`.replace(/\\/g, '/');
}

function isInterestingSourceDirectoryName(name) {
	return new Set([
		'src',
		'app',
		'apps',
		'client',
		'clients',
		'server',
		'servers',
		'packages',
		'extensions',
		'lib',
		'libs',
		'test',
		'tests',
		'scripts'
	]).has(name.toLowerCase());
}

function summarizePackageJson(text) {
	try {
		const pkg = JSON.parse(text);
		const scripts = Object.keys(pkg.scripts || {}).slice(0, 8);
		const dependencyCount = Object.keys(pkg.dependencies || {}).length;
		const devDependencyCount = Object.keys(pkg.devDependencies || {}).length;
		const packageName = pkg.name ? `name=${pkg.name}` : 'name=unknown';
		return `package.json: ${packageName}; scripts=${scripts.length ? scripts.join(', ') : 'none'}; dependencies=${dependencyCount}; devDependencies=${devDependencyCount}`;
	} catch {
		return 'package.json: present but could not be parsed.';
	}
}

function summarizeTomlProject(filename, text) {
	const nameMatch = text.match(/^\s*name\s*=\s*["']([^"']+)["']/m);
	const versionMatch = text.match(/^\s*version\s*=\s*["']([^"']+)["']/m);
	return `${filename}: ${nameMatch ? `name=${nameMatch[1]}` : 'present'}${versionMatch ? `; version=${versionMatch[1]}` : ''}`;
}

function summarizeGoMod(text) {
	const moduleMatch = text.match(/^\s*module\s+(.+)$/m);
	return `go.mod: ${moduleMatch ? `module=${moduleMatch[1].trim()}` : 'present'}`;
}

function summarizeReadme(text) {
	return text
		.split(/\r?\n/)
		.map(line => line.trim())
		.filter(Boolean)
		.slice(0, 4)
		.map(line => truncate(line, 180))
		.join('\n');
}

function isUriInsideAnyWorkspace(uri) {
	const folders = vscode.workspace.workspaceFolders || [];
	return Boolean(uri?.fsPath) && folders.some(folder => isInsideWorkspace(uri.fsPath, folder.uri.fsPath));
}

function getWorkspaceFileLabel(uri) {
	const folders = vscode.workspace.workspaceFolders || [];
	for (const folder of folders) {
		if (isInsideWorkspace(uri.fsPath, folder.uri.fsPath)) {
			return formatWorkspaceLabel(folder, uri.fsPath);
		}
	}
	return uri.fsPath;
}

function normalizeSeverityFilter(value) {
	const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
	switch (normalized) {
		case 'error':
		case 'warning':
		case 'info':
		case 'hint':
			return normalized;
		default:
			return 'all';
	}
}

function diagnosticSeverityLabel(severity) {
	switch (severity) {
		case vscode.DiagnosticSeverity.Error:
			return 'error';
		case vscode.DiagnosticSeverity.Warning:
			return 'warning';
		case vscode.DiagnosticSeverity.Information:
			return 'info';
		case vscode.DiagnosticSeverity.Hint:
		default:
			return 'hint';
	}
}

function diagnosticSeverityOrder(severity) {
	switch (severity) {
		case 'error':
			return 0;
		case 'warning':
			return 1;
		case 'info':
			return 2;
		case 'hint':
		default:
			return 3;
	}
}

function looksLikeActionRequest(request) {
	const haystack = [
		request?.prompt,
		getModeInstructionsText(request)
	].filter(Boolean).join(' ').toLowerCase();

	return /(create|scaffold|build|setup|install|run|start|launch|dev|test|lint|generate|write|edit|update|project|folder|file|fix|debug|implement|vytvor|sprav|urob|spusti|zapni|otestuj|buildni|subor|súbor|priecinok|priečinok|projekt|oprav|upravit|upraviť|nakoduj|nakóduj)/.test(haystack);
}

function looksLikeFileEditRequest(request) {
	const haystack = [
		request?.prompt,
		getModeInstructionsText(request)
	].filter(Boolean).join(' ').toLowerCase();

	return /(create|write|edit|update|modify|replace|rewrite|refactor|implement|patch|change|rename|move|delete|remove|add|generate code|generate file|vytvor|sprav|urob|napis|uprav|prepis|zmen|premenuj|presun|vymaz|odstran|pridaj|subor|file|files|component|function|class|folder|directory|priecinok)/.test(haystack);
}

function looksLikeRepositoryInspectionRequest(request) {
	const haystack = [
		request?.prompt,
		getModeInstructionsText(request)
	].filter(Boolean).join(' ').toLowerCase();

	return /(repo|repository|github|project|codebase|code base|pozri|preskumaj|preskúmaj|analyzuj|analyze|review|inspect|understand|pochop|architekt)/.test(haystack);
}

function looksLikeWorkspaceInspectionRequest(request) {
	const haystack = [
		request?.prompt,
		getModeInstructionsText(request)
	].filter(Boolean).join(' ').toLowerCase();

	return /(workspace|search|find|read|open|list|scan|browse|directory|folder|file|path|problems|problem|diagnostic|diagnostics|error|errors|warning|warnings|najdi|nájdi|hladaj|hľadaj|precitaj|prečítaj|otvor|zoznam|adresar|adresár|subor|súbor|priecinok|priečinok|chyby|problemy|problémy|pokazene|pokazené)/.test(haystack);
}

function looksLikeDiagnosticsRequest(request) {
	const haystack = [
		request?.prompt,
		getModeInstructionsText(request)
	].filter(Boolean).join(' ').toLowerCase();

	return /(problems|problem|diagnostic|diagnostics|error|errors|warning|warnings|chyby|problemy|problémy|pokazene|pokazené|co je pokazene|čo je pokazené|what is broken|what's broken|failing)/.test(haystack);
}

function looksLikeRunRequest(request) {
	const haystack = [
		request?.prompt,
		getModeInstructionsText(request)
	].filter(Boolean).join(' ').toLowerCase();

	return /(run|start|launch|open the app|open this app|spusti|spusť|pusti|zapni|rozbehni|build and run|run this app|spusti aplikaciu|spusti aplikáciu)/.test(haystack);
}

function looksLikeExecutionWorkflowRequest(request) {
	const haystack = [
		request?.prompt,
		getModeInstructionsText(request)
	].filter(Boolean).join(' ').toLowerCase();

	return /(run|start|launch|install|build|test|lint|debug|terminal|powershell|cmd|command|npm|pnpm|yarn|bun|uv|pip|cargo|dotnet|gradle|maven|spusti|pusti|zapni|rozbehni|nainstaluj|buildni|otestuj|debuguj)/.test(haystack);
}

function looksLikeDirectContextAnswerRequest(request) {
	const prompt = String(request?.prompt || '').trim().toLowerCase();
	const hasReferences = Array.isArray(request?.references) && request.references.length > 0;
	const explainLike = /\b(explain|summarize|what does this do|co robi|čo robi|vysvetli|zhrn|sumarizuj|analyzuj tento kod|analyzuj tento kód)\b/.test(prompt);
	return hasReferences && explainLike;
}

function looksLikeAttachedContextOnlyRequest(request) {
	const prompt = String(request?.prompt || '').trim().toLowerCase();
	const hasReferences = Array.isArray(request?.references) && request.references.length > 0;
	const attachedContextAnswerLike = /\b(grammar|grammatical|proofread|proofread this|spelling|mistake|mistakes|review this|check this|check text|review text|fix this text|find mistakes|find errors|chyby|chyb|gramatick|pravopis|skontroluj|pozri text|pozri subor|analyzuj text|summarize this file|summarize this text|vysvetli tento text)\b/.test(prompt);
	return hasReferences && attachedContextAnswerLike;
}

function shouldUseFastPathPrompt(request, toolNames, context) {
	if (toolNames.length > 0) {
		return false;
	}

	if (context.actionRequest || context.repositoryInspectionRequest) {
		return false;
	}

	if (getModeInstructionsText(request)) {
		return false;
	}

	const prompt = String(request?.prompt || '').trim();
	if (!prompt || prompt.length > FAST_PATH_PROMPT_MAX_CHARS) {
		return false;
	}

	return true;
}

function clampLineNumber(value, minimum, maximum) {
	if (!Number.isInteger(value)) {
		return minimum;
	}
	return Math.min(Math.max(value, minimum), maximum);
}

function clampInteger(value, minimum, maximum, fallback) {
	if (!Number.isInteger(value)) {
		return fallback;
	}
	return Math.min(Math.max(value, minimum), maximum);
}

function getDisplayPath(value) {
	return typeof value === 'string' && value.trim() ? value.trim() : '.';
}

function truncate(value, limit) {
	if (typeof value !== 'string' || value.length <= limit) {
		return value;
	}
	return `${value.slice(0, limit)}\n...[truncated]`;
}

function getKeepAlive() {
	return vscode.workspace.getConfiguration('bakyAI').get('keepAlive', '5m');
}

function getBaseUrl() {
	const configured = vscode.workspace.getConfiguration('bakyAI').get('host', 'http://127.0.0.1:11434');
	return String(configured).replace(/\/+$/, '');
}

async function fetchOllamaJson(pathName, init, output, token, options) {
	const response = await fetchOllamaResponse(pathName, init, output, token, undefined, options);
	if (!response.ok) {
		const bodyText = await safeReadText(response);
		throw new Error(`Ollama ${pathName} failed (${response.status}): ${bodyText || response.statusText}`);
	}
	return response.json();
}

async function fetchOllamaResponse(pathName, init, output, token, signal, options = {}) {
	const controller = signal ? undefined : new AbortController();
	const cancellation = signal ? undefined : token?.onCancellationRequested(() => controller.abort());

	try {
		const url = `${getBaseUrl()}${pathName}`;
		output.appendLine(`[ollama] ${init?.method || 'GET'} ${url}`);
		return await fetch(url, {
			...init,
			signal: signal || controller.signal
		});
	} catch (error) {
		if (!options.skipRecovery && !signal && !isAbortError(error) && !token?.isCancellationRequested) {
			try {
				await recoverOllamaConnection(output, token);
				output.appendLine(`[ollama] retrying ${pathName} after automatic recovery`);
				return await fetchOllamaResponse(pathName, init, output, token, signal, { ...options, skipRecovery: true });
			} catch (recoveryError) {
				output.appendLine(`[ollama] automatic recovery failed: ${toErrorMessage(recoveryError)}`);
				throw new Error(`Nepodarilo sa spojit s Ollamou na ${getBaseUrl()}: ${toErrorMessage(error)}. Automatic recovery failed: ${toErrorMessage(recoveryError)}`);
			}
		}
		throw new Error(`Nepodarilo sa spojit s Ollamou na ${getBaseUrl()}: ${toErrorMessage(error)}`);
	} finally {
		cancellation?.dispose();
	}
}

async function recoverOllamaConnection(output, token) {
	if (pendingOllamaRecovery) {
		return pendingOllamaRecovery;
	}

	pendingOllamaRecovery = (async () => {
		const modelsPath = getConfiguredModelsPath()
			|| await getActiveOllamaModelsPath(output)
			|| getDefaultOllamaModelsPath();
		output.appendLine(`[ollama] attempting automatic recovery using ${modelsPath}`);
		await restartOllamaServer(modelsPath, output, token);
		clearCachedModelList();
	})().finally(() => {
		pendingOllamaRecovery = undefined;
	});

	return pendingOllamaRecovery;
}

async function safeReadText(response) {
	try {
		return await response.text();
	} catch {
		return '';
	}
}

function getOllamaSetupRequiredMessage() {
	return OLLAMA_SETUP_REQUIRED_MARKDOWN;
}

function shouldShowOllamaSetupMessage(error) {
	const value = toErrorMessage(error).toLowerCase();
	return value.includes('ollama')
		|| value.includes('local model')
		|| value.includes('lokalny model')
		|| value.includes('/api/tags')
		|| value.includes('/api/chat')
		|| value.includes('/api/pull');
}

function getOllamaSetupMessageForError(error) {
	return shouldShowOllamaSetupMessage(error)
		? getOllamaSetupRequiredMessage()
		: `Baky AI zlyhal: ${toErrorMessage(error)}`;
}

function toErrorMessage(error) {
	if (error instanceof Error) {
		return error.message;
	}
	return String(error);
}

function isAbortError(error) {
	return Boolean(error) && (
		error.name === 'AbortError'
		|| error.code === 'ABORT_ERR'
		|| String(error.message || error).includes('aborted')
	);
}

function deactivate() {}

module.exports = {
	activate,
	deactivate
};
