import { Module, ModuleWithProviders } from '@tsdi/ioc';
import { AgentModelConfigBootstrap, AgentModule, AgentSchedulerBootstrap } from '@tsdi/agent';
import { GATEWAY_CONFIG } from './tokens';
import { defaultGatewayConfig } from './contracts/GatewayConfig';
import { GatewayServer } from './gateway/GatewayServer';
import { GatewayBootstrap } from './gateway/GatewayBootstrap';
import { AuthMiddleware } from './auth/AuthMiddleware';
import { PairingStore } from './auth/PairingStore';
import { RateLimiter } from './auth/RateLimiter';
import { SessionQueue } from './auth/SessionQueue';
import { SessionOwnerStore } from './auth/SessionOwnerStore';
import { HealthHandler } from './api/HealthHandler';
import { SessionHandler } from './api/SessionHandler';
import { MemoryHandler } from './api/MemoryHandler';
import { ToolsHandler } from './api/ToolsHandler';
import { EventHandler } from './api/EventHandler';
import { AuditHandler } from './api/AuditHandler';
import { ReviewHandler } from './api/ReviewHandler';
import { EvalHandler } from './api/EvalHandler';
import { ShareHandler } from './api/ShareHandler';
import { PairHandler } from './api/PairHandler';
import { SessionShareStore } from './share/SessionShareStore';
import { CompactionHistoryHandler } from './api/CompactionHistoryHandler';
import { CommandExchangeHandler } from './api/CommandExchangeHandler';
import { TurnDiagnosticsHandler } from './api/TurnDiagnosticsHandler';
import { SummaryQualityHandler } from './api/SummaryQualityHandler';
import { UsageHandler } from './api/UsageHandler';
import { DelegationHandler } from './api/DelegationHandler';
import { ApprovalHandler } from './api/ApprovalHandler';
import { ArtifactHandler } from './api/ArtifactHandler';
import { StatsHandler } from './api/StatsHandler';
import { AppRpcHandler } from './api/AppRpcHandler';
import { AppRpcServer } from './app-rpc/AppRpcServer';
import { StdioAppRpcServer } from './app-rpc/StdioAppRpcServer';
import { ChatWebSocket } from './ws/ChatWebSocket';
import { SshWebSocket } from './ws/SshWebSocket';
import { AudioSessionHandler } from './audio/AudioSessionHandler';
import { AudioFrameQuota } from './audio/AudioFrameQuota';
import { GatewayConfig } from './contracts/GatewayConfig';
import { createAgentGatewayProviders } from './provider';
import { CloudTaskQueue } from './cloud/CloudTaskQueue';
import { MdnsServiceDiscovery } from './discovery/MdnsServiceDiscovery';
import { QuestionStore } from './app-rpc/QuestionStore';
import { ApprovalWebhookNotifier } from './approval/ApprovalWebhookNotifier';

@Module({
    imports: [AgentModule],
    bootstrap: [AgentModelConfigBootstrap, AgentSchedulerBootstrap, GatewayBootstrap],
    providers: [
        { provide: GATEWAY_CONFIG, useValue: defaultGatewayConfig, asDefault: true },
        AuthMiddleware,
        PairingStore,
        PairHandler,
        RateLimiter,
        SessionQueue,
        SessionOwnerStore,
        GatewayServer,
        GatewayBootstrap,
        HealthHandler,
        SessionHandler,
        MemoryHandler,
        ToolsHandler,
        EventHandler,
        AuditHandler,
        ReviewHandler,
        EvalHandler,
        SessionShareStore,
        ShareHandler,
        CompactionHistoryHandler,
        CommandExchangeHandler,
        TurnDiagnosticsHandler,
        SummaryQualityHandler,
        UsageHandler,
        DelegationHandler,
        ApprovalHandler,
        ArtifactHandler,
        ApprovalWebhookNotifier,
        StatsHandler,
        CloudTaskQueue,
        MdnsServiceDiscovery,
        AppRpcServer,
        AppRpcHandler,
        StdioAppRpcServer,
        ChatWebSocket,
        SshWebSocket,
        AudioSessionHandler,
        AudioFrameQuota,
        QuestionStore
    ],
    exports: [
        GatewayServer,
        GatewayBootstrap,
        AuthMiddleware,
        PairingStore,
        PairHandler,
        RateLimiter,
        SessionQueue,
        SessionOwnerStore,
        HealthHandler,
        SessionHandler,
        MemoryHandler,
        ToolsHandler,
        EventHandler,
        AuditHandler,
        ReviewHandler,
        CompactionHistoryHandler,
        CommandExchangeHandler,
        TurnDiagnosticsHandler,
        SummaryQualityHandler,
        UsageHandler,
        DelegationHandler,
        ApprovalHandler,
        ArtifactHandler,
        StatsHandler,
        CloudTaskQueue,
        MdnsServiceDiscovery,
        AppRpcServer,
        AppRpcHandler,
        StdioAppRpcServer,
        ChatWebSocket,
        SshWebSocket,
        AudioSessionHandler,
        AudioFrameQuota,
        QuestionStore
    ]
})
export class AgentGatewayModule {
    static withOptions(config?: GatewayConfig): ModuleWithProviders<AgentGatewayModule> {
        return {
            module: AgentGatewayModule,
            providers: createAgentGatewayProviders(config)
        };
    }
}
