import { Column, Entity, PrimaryColumn } from 'typeorm';

/**
 * Global, non-secret model configuration (provider/model/profiles/routes).
 *
 * API keys stay in the CLI credential store and settings.json; this table is
 * the primary source for routing configuration and is seeded from
 * settings.json on first startup.
 */
@Entity('agent_model_config')
export class AgentModelConfigEntity {
    @PrimaryColumn()
    key!: string;

    @Column({ type: 'text' })
    value!: string;

    @Column({ type: 'bigint' })
    updatedAt!: number;
}
