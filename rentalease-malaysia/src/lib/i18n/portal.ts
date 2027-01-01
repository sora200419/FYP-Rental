export const portalEn = {
  // Occupancy summaries
  occ_no_rooms: 'No rooms',
  occ_fully_occupied: 'Fully occupied',
  occ_vacant: 'Vacant',
  occ_partial: '{occupied}/{total} occupied',
  occ_available_detail: '{count} available',

  // KYC page (/dashboard/kyc)
  kyc_page_title: 'Identity Verification',
  kyc_page_desc:
    'Verify your identity to unlock full platform access. All documents are stored securely in accordance with PDPA 2010.',
  kyc_under_review_title: 'Under review',
  kyc_under_review_body:
    "Your documents have been submitted and are being reviewed by an admin. You'll receive a notification once approved.",
  kyc_rejected_banner_title: 'Previous submission rejected',
  kyc_rejected_banner_hint: 'Please resubmit with clearer photos.',

  // Profile form
  prof_basic_info: 'Basic Information',
  prof_full_name: 'Full Name',
  prof_email: 'Email Address',
  prof_email_locked_hint: 'Email cannot be changed after registration.',
  prof_phone: 'Phone Number',
  prof_phone_placeholder: 'e.g. 012-3456789',
  prof_identity_section: 'Identity Verification',
  prof_ic_notice_title: 'Why we collect your IC number',
  prof_ic_notice_body:
    'Your Malaysian IC (MyKad) number is used solely to populate the party identification clause in your tenancy agreement, as required under Malaysian tenancy law. This information is stored securely and protected under the Personal Data Protection Act 2010 (PDPA). It will never be shared with third parties and is only visible to your landlord within the generated agreement document.',
  prof_ic_label: 'Malaysian IC Number (MyKad)',
  prof_ic_locked_hint: 'IC number cannot be changed after saving.',
  prof_ic_placeholder: 'e.g. 901231-14-5678',
  prof_ic_rejected_hint:
    'Your KYC was rejected. You may correct your IC number before resubmitting.',
  prof_role_hint_tenant:
    'Your IC number will appear in tenancy agreements as the Tenant party.',
  prof_role_hint_landlord:
    'Your IC number will appear in tenancy agreements as the Landlord party.',
  prof_update_failed: 'Failed to update profile.',
  prof_update_success: 'Profile updated successfully.',
  prof_update_success_ic:
    ' Your IC number will appear in newly generated agreements.',
  prof_network_error: 'Network error. Please try again.',
  prof_saving: 'Saving…',
  prof_save_btn: 'Save Profile',

  // Messages (landlord & shared thread controls)
  msg_landlord_desc: 'In-platform messaging with your tenants.',
  msg_no_tenancies_title: 'No tenancies yet',
  msg_no_tenancies_desc:
    'Messaging will be available once you have tenancies with tenants.',
  msg_conversations: 'Conversations',
  msg_select_conversation: 'Select a conversation',
  msg_remove_attachment: 'Remove attachment',
  msg_attachment_too_large: 'Attachment must be 10 MB or smaller.',
  msg_input_placeholder: 'Type a message… (Enter to send, Shift+Enter for new line)',
  msg_sending: 'Sending…',
  msg_send: 'Send',

  // Landlord properties pages & form
  prop_unverified_title: 'Account not yet verified',
  prop_unverified_has_ic_prefix: 'Complete identity verification on your ',
  prop_unverified_kyc_link: 'KYC page',
  prop_unverified_has_ic_suffix: ' before adding properties.',
  prop_unverified_no_ic_prefix: 'Add your IC number on your ',
  prop_unverified_profile_link: 'Profile page',
  prop_unverified_no_ic_suffix:
    ' then complete identity verification before adding properties.',
  prop_eyebrow: 'Property portfolio',
  prop_title: 'Properties',
  prop_portfolio_count_one: '{count} property in your portfolio',
  prop_portfolio_count_other: '{count} properties in your portfolio',
  prop_add_btn: 'Add Property',
  prop_stat_properties: 'Properties',
  prop_stat_rooms: 'Rooms',
  prop_stat_occupied: 'Occupied',
  prop_stat_pending_verif: 'Pending verification',
  prop_empty_title: 'No properties yet',
  prop_empty_desc_verified:
    'Add your first property to start building your RentalEase portfolio.',
  prop_empty_desc_unverified:
    'Complete identity verification to start adding properties.',
  prop_badge_not_approved: 'Not approved',
  prop_badge_pending_verif: 'Pending verification',
  prop_alert_not_approved:
    'Not approved — open the property to update and resubmit',
  prop_alert_pending_admin: 'Pending admin verification',
  prop_room_count_one: '{count} room',
  prop_room_count_other: '{count} rooms',
  prop_action_add_rooms: 'Add Rooms',
  prop_action_manage: 'Manage',
  prop_items_label: 'properties',

  prop_new_breadcrumb: 'Add New Property',
  prop_new_title: 'Add New Property',
  prop_new_desc:
    "Enter the property address and type. After saving, you'll add individual rooms with their rent amounts.",

  prop_edit_breadcrumb: 'Edit',
  prop_edit_title: 'Edit Property',
  prop_edit_desc_rejected:
    'Saving will send the listing back to an admin for review.',
  prop_edit_desc_verified:
    'Changing the address, city, state or postcode sends the listing back for admin review. Type and description changes keep it verified.',
  prop_edit_desc_pending: 'This listing is waiting for admin review.',
  prop_admin_feedback: 'Admin feedback',

  prop_detail_eyebrow: 'Property detail',
  prop_detail_edit: 'Edit',
  prop_detail_rejected_title: 'This listing was not approved',
  prop_detail_rejected_feedback: 'Admin feedback: {reason}',
  prop_detail_rejected_cta: 'Update the listing and resubmit →',
  prop_detail_pending_notice:
    'Waiting for admin verification. You can add rooms now; tenants can be invited once it is approved.',
  prop_detail_stat_type: 'Property type',
  prop_detail_stat_occupancy: 'Occupancy',
  prop_detail_photos_title: 'Property photos',
  prop_detail_add_photo: 'Add a photo',
  prop_detail_info_title: 'Property Details',
  prop_detail_type: 'Type',
  prop_detail_description: 'Description',
  prop_detail_rooms_heading: 'Rooms ({count})',
  prop_detail_rooms_hint: 'Add at least one room to create tenancies',
  prop_detail_no_rooms_title: 'No rooms added yet',
  prop_detail_no_rooms_desc:
    'Add "Entire Unit" for a single-tenant let, or individual rooms for room-by-room rentals.',
  prop_detail_bathroom_one: '{count} bathroom',
  prop_detail_bathroom_other: '{count} bathrooms',
  prop_detail_per_month: '/month',
  prop_detail_view_tenancy: 'View Tenancy →',
  prop_detail_vacant: 'Vacant',
  prop_detail_view_last_tenancy: 'View last tenancy →',
  prop_detail_create_tenancy: '+ Create Tenancy',

  prop_form_location: 'Location',
  prop_form_location_locked:
    "The address can't be changed while a room has an active or pending tenancy.",
  prop_form_address: 'Street Address',
  prop_form_address_ph: 'e.g. No. 12, Jalan Bukit Bintang',
  prop_form_city: 'City',
  prop_form_city_ph: 'e.g. Kuala Lumpur',
  prop_form_postcode: 'Postcode',
  prop_form_postcode_ph: 'e.g. 50450',
  prop_form_postcode_hint: '5-digit Malaysian postcode',
  prop_form_state: 'State',
  prop_form_state_ph: 'Select a state',
  prop_form_details: 'Property Details',
  prop_form_type: 'Property Type',
  prop_form_type_ph: 'Select property type',
  prop_form_desc: 'Description (optional)',
  prop_form_desc_ph: 'Any additional details',
  prop_form_after_save_title: 'What happens after you save?',
  prop_form_after_save_desc:
    "You'll be taken to the property detail page where you can add rooms (e.g. \"Entire Unit\", \"Master Room\") with individual rent amounts.",
  prop_form_save_error: 'Failed to save property',
  prop_form_saving: 'Saving…',
  prop_form_save_changes: 'Save Changes',
  prop_form_save_property: 'Save Property',

  // Landlord tenancies list, new, renew, terminate
  ten_list_title: 'Tenancies',
  ten_list_count_one: '{count} tenancy',
  ten_list_count_other: '{count} tenancies',
  ten_list_count_all: 'across all properties',
  ten_list_count_status: 'with status {status}',
  ten_list_new_btn: 'New Tenancy',
  ten_list_empty_filtered_title: 'No matching tenancies',
  ten_list_empty_all_title: 'No tenancies yet',
  ten_list_empty_filtered_desc: 'Try switching to another status filter.',
  ten_list_empty_all_desc:
    'Go to a property, add rooms, then create a tenancy from a vacant room.',
  ten_list_show_all: 'Show All Tenancies',
  ten_list_go_properties: 'Go to Properties',
  ten_list_per_mo: '{amount}/mo',
  ten_list_no_agreement: 'No agreement yet',
  ten_list_items_label: 'tenancies',

  ten_new_no_room_title: 'No room selected',
  ten_new_no_room_desc:
    'Please go to a property, select an available room, and click "Create Tenancy" from there.',
  ten_new_not_found_title: 'Room not found',
  ten_new_not_found_desc:
    'This room does not exist or does not belong to your account.',
  ten_new_back_properties: '← Back to Properties',
  ten_new_breadcrumb: 'Create New Tenancy',
  ten_new_creating_for: 'Creating tenancy for',
  ten_new_default_rent: 'Default rent: {amount}/month',
  ten_new_change_room: '← Change room',

  ten_renew_breadcrumb: 'Renew',
  ten_renew_title: 'Renew Tenancy',
  ten_renew_desc:
    'Create a new tenancy for {name} in the same room. The tenant will receive an invitation to accept the renewed terms.',
  ten_renew_start_label: 'New Start Date',
  ten_renew_end_label: 'New End Date',
  ten_renew_rent_label: 'Monthly Rent (RM)',
  ten_renew_deposit_label: 'Security Deposit (RM)',
  ten_renew_notice:
    'A new tenancy invitation will be sent to the tenant. They must accept before you can draft a new agreement.',
  ten_renew_err_past: 'Renewal start date cannot be in the past.',
  ten_renew_err_after_end: 'Renewal must start after the current tenancy end date.',
  ten_renew_err_end_order: 'End date must be after the start date.',
  ten_renew_err_generic: 'Failed to create renewal',
  ten_renew_err_unexpected: 'Something went wrong',
  ten_renew_submitting: 'Creating renewal…',
  ten_renew_submit: 'Create Renewal Tenancy',

  ten_term_breadcrumb: 'Serve Notice',
  ten_term_title: 'Serve Notice to Quit',
  ten_term_desc:
    'Formally terminate this tenancy with {name}. This action is recorded with a timestamp and cannot be undone.',
  ten_term_warn_title: 'This is a legal notice of termination',
  ten_term_warn_body:
    'Ensure you have provided the required notice period as stated in the tenancy agreement before proceeding. The tenancy status will be changed to Terminated immediately.',
  ten_term_reason_label: 'Reason for termination',
  ten_term_reason_ph:
    'State the grounds for termination (e.g. breach of tenancy terms, non-payment of rent, mutual agreement, sale of property)…',
  ten_term_confirm_text:
    'I confirm that I have provided the required notice period as per the tenancy agreement and Malaysian tenancy law, and I understand this action is irreversible.',
  ten_term_err_confirm: 'Please check the confirmation box to proceed.',
  ten_term_err_generic: 'Failed to terminate tenancy',
  ten_term_submitting: 'Processing…',
  ten_term_submit: 'Serve Notice & Terminate',
} as const satisfies Record<string, string>;

export const portalMs: Record<keyof typeof portalEn, string> = {
  // Occupancy summaries
  occ_no_rooms: 'Tiada bilik',
  occ_fully_occupied: 'Penuh didiami',
  occ_vacant: 'Kosong',
  occ_partial: '{occupied}/{total} didiami',
  occ_available_detail: '{count} tersedia',

  // KYC page (/dashboard/kyc)
  kyc_page_title: 'Pengesahan Identiti',
  kyc_page_desc:
    'Sahkan identiti anda untuk membuka akses penuh platform. Semua dokumen disimpan dengan selamat mengikut PDPA 2010.',
  kyc_under_review_title: 'Sedang disemak',
  kyc_under_review_body:
    'Dokumen anda telah dihantar dan sedang disemak oleh pentadbir. Anda akan menerima pemberitahuan sebaik sahaja diluluskan.',
  kyc_rejected_banner_title: 'Penghantaran sebelum ini ditolak',
  kyc_rejected_banner_hint: 'Sila hantar semula dengan gambar yang lebih jelas.',

  // Profile form
  prof_basic_info: 'Maklumat Asas',
  prof_full_name: 'Nama Penuh',
  prof_email: 'Alamat E-mel',
  prof_email_locked_hint: 'E-mel tidak boleh ditukar selepas pendaftaran.',
  prof_phone: 'Nombor Telefon',
  prof_phone_placeholder: 'cth. 012-3456789',
  prof_identity_section: 'Pengesahan Identiti',
  prof_ic_notice_title: 'Mengapa kami mengumpul nombor KP anda',
  prof_ic_notice_body:
    'Nombor Kad Pengenalan (MyKad) anda hanya digunakan untuk mengisi fasal pengenalan pihak dalam perjanjian penyewaan seperti yang dikehendaki undang-undang penyewaan Malaysia. Maklumat ini disimpan dengan selamat dan dilindungi di bawah Akta Perlindungan Data Peribadi 2010 (PDPA). Ia tidak akan dikongsi dengan pihak ketiga dan hanya boleh dilihat oleh tuan rumah anda dalam dokumen perjanjian yang dijana.',
  prof_ic_label: 'Nombor Kad Pengenalan Malaysia (MyKad)',
  prof_ic_locked_hint: 'Nombor KP tidak boleh ditukar selepas disimpan.',
  prof_ic_placeholder: 'cth. 901231-14-5678',
  prof_ic_rejected_hint:
    'KYC anda ditolak. Anda boleh membetulkan nombor KP sebelum menghantar semula.',
  prof_role_hint_tenant:
    'Nombor KP anda akan dipaparkan dalam perjanjian penyewaan sebagai pihak Penyewa.',
  prof_role_hint_landlord:
    'Nombor KP anda akan dipaparkan dalam perjanjian penyewaan sebagai pihak Tuan Rumah.',
  prof_update_failed: 'Gagal mengemas kini profil.',
  prof_update_success: 'Profil berjaya dikemas kini.',
  prof_update_success_ic:
    ' Nombor KP anda akan dipaparkan dalam perjanjian baharu yang dijana.',
  prof_network_error: 'Ralat rangkaian. Sila cuba lagi.',
  prof_saving: 'Menyimpan…',
  prof_save_btn: 'Simpan Profil',

  // Messages (landlord & shared thread controls)
  msg_landlord_desc: 'Mesej dalam platform bersama penyewa anda.',
  msg_no_tenancies_title: 'Belum ada penyewaan',
  msg_no_tenancies_desc:
    'Mesej akan tersedia selepas anda mempunyai penyewaan dengan penyewa.',
  msg_conversations: 'Perbualan',
  msg_select_conversation: 'Pilih perbualan',
  msg_remove_attachment: 'Buang lampiran',
  msg_attachment_too_large: 'Lampiran mestilah bersaiz 10 MB atau kurang.',
  msg_input_placeholder: 'Taip mesej… (Enter untuk hantar, Shift+Enter untuk baris baharu)',
  msg_sending: 'Menghantar…',
  msg_send: 'Hantar',

  // Landlord properties pages & form
  prop_unverified_title: 'Akaun belum disahkan',
  prop_unverified_has_ic_prefix: 'Lengkapkan pengesahan identiti di ',
  prop_unverified_kyc_link: 'halaman KYC',
  prop_unverified_has_ic_suffix: ' sebelum menambah hartanah.',
  prop_unverified_no_ic_prefix: 'Tambah nombor KP anda di ',
  prop_unverified_profile_link: 'halaman Profil',
  prop_unverified_no_ic_suffix:
    ' kemudian lengkapkan pengesahan identiti sebelum menambah hartanah.',
  prop_eyebrow: 'Portfolio hartanah',
  prop_title: 'Hartanah',
  prop_portfolio_count_one: '{count} hartanah dalam portfolio anda',
  prop_portfolio_count_other: '{count} hartanah dalam portfolio anda',
  prop_add_btn: 'Tambah Hartanah',
  prop_stat_properties: 'Hartanah',
  prop_stat_rooms: 'Bilik',
  prop_stat_occupied: 'Didiami',
  prop_stat_pending_verif: 'Menunggu pengesahan',
  prop_empty_title: 'Belum ada hartanah',
  prop_empty_desc_verified:
    'Tambah hartanah pertama anda untuk mula membina portfolio RentalEase.',
  prop_empty_desc_unverified:
    'Lengkapkan pengesahan identiti untuk mula menambah hartanah.',
  prop_badge_not_approved: 'Tidak diluluskan',
  prop_badge_pending_verif: 'Menunggu pengesahan',
  prop_alert_not_approved:
    'Tidak diluluskan — buka hartanah untuk kemas kini dan hantar semula',
  prop_alert_pending_admin: 'Menunggu pengesahan pentadbir',
  prop_room_count_one: '{count} bilik',
  prop_room_count_other: '{count} bilik',
  prop_action_add_rooms: 'Tambah Bilik',
  prop_action_manage: 'Urus',
  prop_items_label: 'hartanah',

  prop_new_breadcrumb: 'Tambah Hartanah Baharu',
  prop_new_title: 'Tambah Hartanah Baharu',
  prop_new_desc:
    'Masukkan alamat dan jenis hartanah. Selepas menyimpan, anda boleh menambah bilik individu bersama kadar sewa.',

  prop_edit_breadcrumb: 'Sunting',
  prop_edit_title: 'Sunting Hartanah',
  prop_edit_desc_rejected:
    'Menyimpan perubahan akan menghantar semula penyenaraian kepada pentadbir untuk semakan.',
  prop_edit_desc_verified:
    'Menukar alamat, bandar, negeri atau poskod akan menghantar semula penyenaraian untuk semakan pentadbir. Perubahan jenis dan penerangan mengekalkan status disahkan.',
  prop_edit_desc_pending: 'Penyenaraian ini sedang menunggu semakan pentadbir.',
  prop_admin_feedback: 'Maklum balas pentadbir',

  prop_detail_eyebrow: 'Butiran hartanah',
  prop_detail_edit: 'Sunting',
  prop_detail_rejected_title: 'Penyenaraian ini tidak diluluskan',
  prop_detail_rejected_feedback: 'Maklum balas pentadbir: {reason}',
  prop_detail_rejected_cta: 'Kemas kini penyenaraian dan hantar semula →',
  prop_detail_pending_notice:
    'Menunggu pengesahan pentadbir. Anda boleh menambah bilik sekarang; penyewa boleh dijemput selepas diluluskan.',
  prop_detail_stat_type: 'Jenis hartanah',
  prop_detail_stat_occupancy: 'Kadar penghunian',
  prop_detail_photos_title: 'Foto hartanah',
  prop_detail_add_photo: 'Tambah foto',
  prop_detail_info_title: 'Butiran Hartanah',
  prop_detail_type: 'Jenis',
  prop_detail_description: 'Penerangan',
  prop_detail_rooms_heading: 'Bilik ({count})',
  prop_detail_rooms_hint: 'Tambah sekurang-kurangnya satu bilik untuk mencipta penyewaan',
  prop_detail_no_rooms_title: 'Belum ada bilik ditambah',
  prop_detail_no_rooms_desc:
    'Tambah "Unit Keseluruhan" untuk sewaan seorang penyewa, atau bilik individu untuk sewaan mengikut bilik.',
  prop_detail_bathroom_one: '{count} bilik air',
  prop_detail_bathroom_other: '{count} bilik air',
  prop_detail_per_month: '/bulan',
  prop_detail_view_tenancy: 'Lihat Penyewaan →',
  prop_detail_vacant: 'Kosong',
  prop_detail_view_last_tenancy: 'Lihat penyewaan terakhir →',
  prop_detail_create_tenancy: '+ Cipta Penyewaan',

  prop_form_location: 'Lokasi',
  prop_form_location_locked:
    'Alamat tidak boleh ditukar semasa terdapat bilik dengan penyewaan aktif atau menunggu.',
  prop_form_address: 'Alamat Jalan',
  prop_form_address_ph: 'cth. No. 12, Jalan Bukit Bintang',
  prop_form_city: 'Bandar',
  prop_form_city_ph: 'cth. Kuala Lumpur',
  prop_form_postcode: 'Poskod',
  prop_form_postcode_ph: 'cth. 50450',
  prop_form_postcode_hint: 'Poskod Malaysia 5 digit',
  prop_form_state: 'Negeri',
  prop_form_state_ph: 'Pilih negeri',
  prop_form_details: 'Butiran Hartanah',
  prop_form_type: 'Jenis Hartanah',
  prop_form_type_ph: 'Pilih jenis hartanah',
  prop_form_desc: 'Penerangan (pilihan)',
  prop_form_desc_ph: 'Sebarang maklumat tambahan',
  prop_form_after_save_title: 'Apa yang berlaku selepas anda menyimpan?',
  prop_form_after_save_desc:
    'Anda akan dibawa ke halaman butiran hartanah di mana anda boleh menambah bilik (cth. "Unit Keseluruhan", "Bilik Utama") dengan kadar sewa masing-masing.',
  prop_form_save_error: 'Gagal menyimpan hartanah',
  prop_form_saving: 'Menyimpan…',
  prop_form_save_changes: 'Simpan Perubahan',
  prop_form_save_property: 'Simpan Hartanah',

  // Landlord tenancies list, new, renew, terminate
  ten_list_title: 'Penyewaan',
  ten_list_count_one: '{count} penyewaan',
  ten_list_count_other: '{count} penyewaan',
  ten_list_count_all: 'merentas semua hartanah',
  ten_list_count_status: 'dengan status {status}',
  ten_list_new_btn: 'Penyewaan Baharu',
  ten_list_empty_filtered_title: 'Tiada penyewaan yang sepadan',
  ten_list_empty_all_title: 'Belum ada penyewaan',
  ten_list_empty_filtered_desc: 'Cuba tukar ke penapis status lain.',
  ten_list_empty_all_desc:
    'Buka hartanah, tambah bilik, kemudian cipta penyewaan daripada bilik yang kosong.',
  ten_list_show_all: 'Papar Semua Penyewaan',
  ten_list_go_properties: 'Ke Hartanah',
  ten_list_per_mo: '{amount}/bln',
  ten_list_no_agreement: 'Belum ada perjanjian',
  ten_list_items_label: 'penyewaan',

  ten_new_no_room_title: 'Tiada bilik dipilih',
  ten_new_no_room_desc:
    'Sila buka hartanah, pilih bilik yang tersedia dan klik "Cipta Penyewaan" di sana.',
  ten_new_not_found_title: 'Bilik tidak ditemui',
  ten_new_not_found_desc:
    'Bilik ini tidak wujud atau bukan milik akaun anda.',
  ten_new_back_properties: '← Kembali ke Hartanah',
  ten_new_breadcrumb: 'Cipta Penyewaan Baharu',
  ten_new_creating_for: 'Mencipta penyewaan untuk',
  ten_new_default_rent: 'Sewa lalai: {amount}/bulan',
  ten_new_change_room: '← Tukar bilik',

  ten_renew_breadcrumb: 'Perbaharui',
  ten_renew_title: 'Perbaharui Penyewaan',
  ten_renew_desc:
    'Cipta penyewaan baharu untuk {name} di bilik yang sama. Penyewa akan menerima jemputan untuk menerima terma pembaharuan.',
  ten_renew_start_label: 'Tarikh Mula Baharu',
  ten_renew_end_label: 'Tarikh Tamat Baharu',
  ten_renew_rent_label: 'Sewa Bulanan (RM)',
  ten_renew_deposit_label: 'Deposit Keselamatan (RM)',
  ten_renew_notice:
    'Jemputan penyewaan baharu akan dihantar kepada penyewa. Mereka perlu menerimanya sebelum anda boleh merangka perjanjian baharu.',
  ten_renew_err_past: 'Tarikh mula pembaharuan tidak boleh pada masa lalu.',
  ten_renew_err_after_end: 'Pembaharuan mesti bermula selepas tarikh tamat penyewaan semasa.',
  ten_renew_err_end_order: 'Tarikh tamat mestilah selepas tarikh mula.',
  ten_renew_err_generic: 'Gagal mencipta pembaharuan',
  ten_renew_err_unexpected: 'Sesuatu telah berlaku',
  ten_renew_submitting: 'Mencipta pembaharuan…',
  ten_renew_submit: 'Cipta Penyewaan Pembaharuan',

  ten_term_breadcrumb: 'Hantar Notis',
  ten_term_title: 'Hantar Notis Keluar',
  ten_term_desc:
    'Tamatkan penyewaan ini secara rasmi dengan {name}. Tindakan ini direkodkan dengan cap masa dan tidak boleh dibatalkan.',
  ten_term_warn_title: 'Ini adalah notis penamatan yang sah dari segi undang-undang',
  ten_term_warn_body:
    'Pastikan anda telah memberi tempoh notis yang diperlukan seperti dalam perjanjian penyewaan sebelum meneruskan. Status penyewaan akan ditukar kepada Ditamatkan serta-merta.',
  ten_term_reason_label: 'Sebab penamatan',
  ten_term_reason_ph:
    'Nyatakan alasan penamatan (cth. pelanggaran terma penyewaan, tidak membayar sewa, persetujuan bersama, penjualan hartanah)…',
  ten_term_confirm_text:
    'Saya mengesahkan bahawa saya telah memberikan tempoh notis yang diperlukan mengikut perjanjian penyewaan dan undang-undang penyewaan Malaysia, serta memahami tindakan ini tidak boleh dibatalkan.',
  ten_term_err_confirm: 'Sila tandakan kotak pengesahan untuk meneruskan.',
  ten_term_err_generic: 'Gagal menamatkan penyewaan',
  ten_term_submitting: 'Memproses…',
  ten_term_submit: 'Hantar Notis & Tamatkan',
};
