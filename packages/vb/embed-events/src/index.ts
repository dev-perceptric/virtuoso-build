// VirtuosoBuild: message names the builder sends to a host page when it runs in an iframe.
// Written for VirtuosoBuild from how the web app uses these names. MIT.

export enum ActivepiecesClientEventName {
  CLIENT_INIT = 'VB_CLIENT_INIT',
  CLIENT_ROUTE_CHANGED = 'VB_CLIENT_ROUTE_CHANGED',
  CLIENT_NEW_CONNECTION_DIALOG_CLOSED = 'VB_CLIENT_NEW_CONNECTION_DIALOG_CLOSED',
  CLIENT_SHOW_CONNECTION_IFRAME = 'VB_CLIENT_SHOW_CONNECTION_IFRAME',
  CLIENT_CONNECTION_NAME_IS_INVALID = 'VB_CLIENT_CONNECTION_NAME_IS_INVALID',
  CLIENT_AUTHENTICATION_SUCCESS = 'VB_CLIENT_AUTHENTICATION_SUCCESS',
  CLIENT_AUTHENTICATION_FAILED = 'VB_CLIENT_AUTHENTICATION_FAILED',
  CLIENT_CONFIGURATION_FINISHED = 'VB_CLIENT_CONFIGURATION_FINISHED',
  CLIENT_CONNECTION_PIECE_NOT_FOUND = 'VB_CLIENT_CONNECTION_PIECE_NOT_FOUND',
  CLIENT_BUILDER_HOME_BUTTON_CLICKED = 'VB_CLIENT_BUILDER_HOME_BUTTON_CLICKED',
  CLIENT_SHOW_MCP_IFRAME = 'VB_CLIENT_SHOW_MCP_IFRAME',
  CLIENT_MCP_SETTINGS_DIALOG_CLOSED = 'VB_CLIENT_MCP_SETTINGS_DIALOG_CLOSED',
  CLIENT_MCP_OAUTH_APPROVED = 'VB_CLIENT_MCP_OAUTH_APPROVED',
  CLIENT_MCP_OAUTH_DENIED = 'VB_CLIENT_MCP_OAUTH_DENIED',
}

export enum ActivepiecesVendorEventName {
  VENDOR_INIT = 'VB_VENDOR_INIT',
  VENDOR_ROUTE_CHANGED = 'VB_VENDOR_ROUTE_CHANGED',
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = any

type ClientEvent<T extends ActivepiecesClientEventName> = { type: T; data: Data }
type VendorEvent<T extends ActivepiecesVendorEventName> = { type: T; data: Data }

export type ActivepiecesClientInit = ClientEvent<ActivepiecesClientEventName.CLIENT_INIT>
export type ActivepiecesClientAuthenticationSuccess = ClientEvent<ActivepiecesClientEventName.CLIENT_AUTHENTICATION_SUCCESS>
export type ActivepiecesClientAuthenticationFailed = ClientEvent<ActivepiecesClientEventName.CLIENT_AUTHENTICATION_FAILED>
export type ActivepiecesClientConfigurationFinished = ClientEvent<ActivepiecesClientEventName.CLIENT_CONFIGURATION_FINISHED>
export type ActivepiecesClientShowConnectionIframe = ClientEvent<ActivepiecesClientEventName.CLIENT_SHOW_CONNECTION_IFRAME>
export type ActivepiecesClientConnectionNameIsInvalid = ClientEvent<ActivepiecesClientEventName.CLIENT_CONNECTION_NAME_IS_INVALID>
export type ActivepiecesClientConnectionPieceNotFound = ClientEvent<ActivepiecesClientEventName.CLIENT_CONNECTION_PIECE_NOT_FOUND>
export type ActivepiecesNewConnectionDialogClosed = ClientEvent<ActivepiecesClientEventName.CLIENT_NEW_CONNECTION_DIALOG_CLOSED>
export type ActivepiecesClientShowMcpIframe = ClientEvent<ActivepiecesClientEventName.CLIENT_SHOW_MCP_IFRAME>
export type ActivepiecesClientMcpSettingsDialogClosed = ClientEvent<ActivepiecesClientEventName.CLIENT_MCP_SETTINGS_DIALOG_CLOSED>
export type ActivepiecesClientMcpOAuthApproved = ClientEvent<ActivepiecesClientEventName.CLIENT_MCP_OAUTH_APPROVED>
export type ActivepiecesClientMcpOAuthDenied = ClientEvent<ActivepiecesClientEventName.CLIENT_MCP_OAUTH_DENIED>
export type ActivepiecesVendorInit = VendorEvent<ActivepiecesVendorEventName.VENDOR_INIT>
export type ActivepiecesVendorRouteChanged = VendorEvent<ActivepiecesVendorEventName.VENDOR_ROUTE_CHANGED>

export const NEW_CONNECTION_QUERY_PARAMS = {
  name: 'pieceName',
  connectionName: 'connectionName',
  randomId: 'randomId',
} as const
