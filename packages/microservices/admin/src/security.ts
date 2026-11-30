import { RequestContext, RequestHandler, RequestInterceptor, RestfulRequestAdapter } from '@tsdi/common';
import {
    ServiceFeatureFn,
    ServiceFeatureKind,
    getServiceInterceptorsToken,
    makeServiceFeature
} from '@tsdi/service';
import { HttpRequestMessage } from '@tsdi/http-microservice';

/**
 * Security headers for the admin console/API.
 *
 * Applied before auth so even 401/403 responses carry the headers. CSP keeps
 * scripts same-origin and forbids inline/eval scripts: the AOT build
 * precompiles template expressions, so the console does not need
 * `'unsafe-eval'`. Inline styles are used by templates.
 */
export class GatewayAdminSecurityInterceptor implements RequestInterceptor<HttpRequestMessage, any, RequestContext> {
    intercept(
        input: HttpRequestMessage,
        next: RequestHandler<HttpRequestMessage, any, RequestContext>,
        context: RequestContext
    ): any {
        const adapter = context.get(RestfulRequestAdapter) as any;
        if (adapter?.setHeader) {
            adapter.setHeader('x-content-type-options', 'nosniff');
            adapter.setHeader('x-frame-options', 'DENY');
            adapter.setHeader('referrer-policy', 'no-referrer');
            adapter.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=()');
            adapter.setHeader('cross-origin-opener-policy', 'same-origin');
            adapter.setHeader('cross-origin-resource-policy', 'same-origin');
            adapter.setHeader(
                'content-security-policy',
                "default-src 'self'; img-src 'self' data: blob:; " +
                "style-src 'self' 'unsafe-inline'; script-src 'self'; " +
                "connect-src 'self'; font-src 'self' data:; " +
                "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
            );
            const proto = String((input as any)?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
            const secure = proto === 'https' || !!(input as any)?.socket?.encrypted;
            if (secure) {
                adapter.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
            }
        }
        return next.handle(input, context);
    }
}

/** Register admin security headers on the host's HTTP interceptor chain. */
export function useGatewayAdminSecurity(): ServiceFeatureFn<ServiceFeatureKind.Interceptors> {
    return (config) => makeServiceFeature(
        ServiceFeatureKind.Interceptors,
        [
            GatewayAdminSecurityInterceptor,
            {
                provide: getServiceInterceptorsToken(config),
                useExisting: GatewayAdminSecurityInterceptor,
                multi: true,
                multiOrder: -400
            } as any
        ],
        config
    );
}
