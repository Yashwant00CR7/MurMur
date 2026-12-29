// Shared module — ChatContext writes here; NotificationContext and the Android link read it.
let _activeConversationId = null;
let _chats = [];

export const setActiveConvId = (id) => { _activeConversationId = id; };
export const getActiveConvId = ()  => _activeConversationId;

export const setChats = (chats) => { _chats = chats; };
export const getChats = () => _chats;
