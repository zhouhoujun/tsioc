import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Content-addressed media payload referenced from message parts as `blob:<hash>`. */
@Entity('agent_media_blob')
export class AgentMediaBlobEntity {
    @PrimaryColumn()
    hash!: string;

    @Column({ type: 'varchar', nullable: true })
    mediaType!: string | null;

    @Column({ type: 'text' })
    data!: string;

    @Column({ type: 'bigint' })
    size!: number;

    @Column({ type: 'bigint' })
    createdAt!: number;
}
