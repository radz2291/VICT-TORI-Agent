import {
  prepareMastraRouterModelFactory, prepareMastraTurnExecutor,
  type MastraProductAgentConfig, type MastraRouterConnection, type MastraTurnExecutorDeps,
} from '@victframework/mastra';
import type { AgentCredentialPort, AgentProfileActivation, AgentTurnAdmissionBinding } from '@victframework/runtime';

/**
 * Use only the VICT-installed bridge and native Mastra model factory. The
 * caller resolves these inputs from the authenticated session, current native
 * release, approved connection and exact activated profile, never from a DTO.
 */
export async function prepareNativeToriExecutor(options:{
  readonly binding:AgentTurnAdmissionBinding;
  readonly activation:AgentProfileActivation;
  readonly connection:MastraRouterConnection & {readonly id:string};
  readonly credentials:AgentCredentialPort;
  readonly composition:Pick<MastraTurnExecutorDeps,'stores'|'hub'|'capabilityBridge'>;
  readonly agentConfig:Omit<MastraProductAgentConfig,'modelFactory'|'capabilityTools'>;
}){
  const {binding,activation,connection}=options;
  const pin=activation.profile.profile.modelProfile;
  if(binding.agentProfileVersion!==activation.agentProfileVersion||
     binding.activationVersion!==activation.activationVersion||
     binding.providerConnectionId!==connection.id||
     binding.providerId!==connection.providerId||
     binding.providerId!==pin.provider||
     pin.routerModel!==binding.providerId+'/'+binding.modelId) return;
  const modelFactory=await prepareMastraRouterModelFactory({connection,pin,credentials:options.credentials});
  return prepareMastraTurnExecutor({
    ...options.composition,activation,agentConfig:{...options.agentConfig,modelFactory},
    allowedTools:binding.allowedTools,
  });
}
