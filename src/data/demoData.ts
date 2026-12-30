import type { GenealogyData } from '../types/genealogy';

export const DEMO_DATA: GenealogyData = {
  version: 2,
  people: [
    {
      id: 'p-roland',
      firstName: 'Roland',
      middleNames: 'Martin',
      lastName: 'Weinmann',
      gender: 'M',
      birthDateText: '26 janvier 1934',
      birthYear: 1934,
      birthPlace: 'Metz (57)',
      deathDateText: '11 août 1989',
      deathYear: 1989,
      deathPlace: 'Metz (57)',
      isLiving: false,
      bio: "Né et décédé à Metz. Décédé à l'âge de 55 ans.",
    },
    {
      id: 'p-eliane',
      firstName: 'Éliane',
      lastName: 'Weinmann',
      maidenName: 'Weinberg',
      gender: 'F',
      isLiving: false,
    },
    {
      id: 'p-pere',
      firstName: '[Prénom père]',
      lastName: 'Weinmann',
      gender: 'M',
      isLiving: true,
    },
    {
      id: 'p-mere',
      firstName: '[Prénom mère]',
      lastName: '[Nom de naissance]',
      gender: 'F',
      isLiving: true,
    },
    {
      id: 'p-erwan',
      firstName: 'Erwan',
      lastName: 'Weinmann',
      gender: 'M',
      isLiving: true,
    },
  ],
  unions: [
    {
      id: 'u-gp-paternels',
      partner1Id: 'p-roland',
      partner2Id: 'p-eliane',
      unionType: 'marriage',
      childrenIds: ['p-pere'],
    },
    {
      id: 'u-parents',
      partner1Id: 'p-pere',
      partner2Id: 'p-mere',
      unionType: 'marriage',
      childrenIds: ['p-erwan'],
    },
  ],
  media: [
    {
      id: 'm-roland-deces',
      personId: 'p-roland',
      type: 'act_scan',
      title: 'Référence acte de décès (INSEE)',
      dateText: '11 août 1989',
      archiveRef: 'Acte de décès n° 1351 — Mairie de Metz (1989)',
      transcription:
        'Roland Martin WEINMANN, né le 26/01/1934 à Metz (57), décédé le 11/08/1989 à Metz (57). Copie intégrale à demander en mairie pour identifier ses parents.',
    },
  ],
};
