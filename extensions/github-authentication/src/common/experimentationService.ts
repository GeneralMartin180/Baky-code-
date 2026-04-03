/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import type { ExtensionContext } from 'vscode';

export class ExperimentationTelemetry {
	constructor(_context: ExtensionContext, _baseReporter?: unknown) { }

	async sendTelemetryEvent(_eventName: string, _properties?: Record<string, string>, _measurements?: Record<string, number>) { }

	async sendTelemetryErrorEvent(_eventName: string, _properties?: Record<string, string>, _measurements?: Record<string, number>) { }

	setSharedProperty(_name: string, _value: string): void { }

	postEvent(_eventName: string, _props: Map<string, string>): void { }

	dispose(): Promise<void> {
		return Promise.resolve();
	}
}
